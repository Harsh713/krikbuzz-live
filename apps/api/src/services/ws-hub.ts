import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { WsServerMessage } from '@krikbuzz/shared';
import { generateAndPublishCommentary } from './ai/commentary.service.js';
import { generateAndPublishInningsSummary } from './ai/summary.service.js';
import { getBallsSince, getMatchStatus, onBallRecorded } from './match.service.js';
import { scoreOver } from './predictions.service.js';
import { pubsub } from './pubsub.js';
import { notifyWicket } from './push.service.js';

interface BufferedFrame {
  event: WsServerMessage;
  raw: string;
}

interface ClientState {
  ws: WebSocket;
  matchId: string;
  state: 'REPLAYING' | 'LIVE';
  isAlive: boolean;
  buffer: BufferedFrame[];
}

const HEARTBEAT_INTERVAL_MS = 25_000;
const MAX_BUFFERED_BYTES = 1_048_576; // 1 MB backpressure guard

const rooms = new Map<string, Set<ClientState>>();

let wss: WebSocketServer | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;
let unsubscribePubSub: (() => void) | null = null;
let unsubscribeBalls: (() => void) | null = null;

function addToRoom(client: ClientState): void {
  let room = rooms.get(client.matchId);
  if (!room) {
    room = new Set<ClientState>();
    rooms.set(client.matchId, room);
  }
  room.add(client);
}

function removeFromRoom(client: ClientState): void {
  const room = rooms.get(client.matchId);
  if (!room) return;
  room.delete(client);
  if (room.size === 0) {
    rooms.delete(client.matchId);
  }
}

function safeSend(ws: WebSocket, raw: string): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
    return; // Protect server memory from slow consumers
  }
  ws.send(raw);
}

function broadcastToLocalRoom(matchId: string, event: WsServerMessage): void {
  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;

  // Serialize ONCE for all connected clients in this match room
  const raw = JSON.stringify(event);

  for (const client of room) {
    if (client.state === 'REPLAYING') {
      client.buffer.push({ event, raw });
    } else {
      safeSend(client.ws, raw);
    }
  }
}

export function getConnectedClientCount(matchId?: string): number {
  if (matchId) {
    return rooms.get(matchId)?.size ?? 0;
  }
  let total = 0;
  for (const room of rooms.values()) {
    total += room.size;
  }
  return total;
}

async function handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
  const url = new URL(req.url ?? '/ws', `http://${req.headers.host ?? 'localhost'}`);
  const matchId = (url.searchParams.get('matchId') ?? '').trim();
  const rawSince = url.searchParams.get('since');

  if (!matchId) {
    ws.send(
      JSON.stringify({
        type: 'error',
        code: 'INVALID_MATCH_ID',
        message: 'Query parameter matchId is required',
      } satisfies WsServerMessage),
    );
    ws.close(1008, 'matchId required');
    return;
  }

  let since = 0;
  if (rawSince !== null && rawSince !== '') {
    const parsed = Number(rawSince);
    if (!Number.isInteger(parsed) || parsed < 0) {
      ws.send(
        JSON.stringify({
          type: 'error',
          code: 'INVALID_SINCE',
          message: 'Query parameter since must be a non-negative integer',
        } satisfies WsServerMessage),
      );
      ws.close(1008, 'invalid since');
      return;
    }
    since = parsed;
  }

  const client: ClientState = {
    ws,
    matchId,
    state: 'REPLAYING',
    isAlive: true,
    buffer: [],
  };

  // CRITICAL ORDER: Register in room BEFORE querying Postgres so zero live balls are lost
  // during the replay window!
  addToRoom(client);

  ws.on('pong', () => {
    client.isAlive = true;
  });
  ws.on('close', () => {
    removeFromRoom(client);
  });
  ws.on('error', () => {
    removeFromRoom(client);
  });

  try {
    const status = await getMatchStatus(matchId);
    if (!status) {
      safeSend(
        ws,
        JSON.stringify({
          type: 'error',
          code: 'MATCH_NOT_FOUND',
          message: `Match '${matchId}' not found`,
        } satisfies WsServerMessage),
      );
      ws.close(1008, 'match not found');
      return;
    }

    // 1. Replay every missed ball from Postgres in strictly ascending seq order
    const missedBalls = await getBallsSince(matchId, since);
    if (ws.readyState !== WebSocket.OPEN) return;

    let lastSentSeq = since;
    for (const ball of missedBalls) {
      safeSend(ws, JSON.stringify(ball));
      if (ball.seq > lastSentSeq) {
        lastSentSeq = ball.seq;
      }
    }

    // 2. Drain buffered live frames synchronously, skipping any ball already sent (zero duplicates!)
    while (client.buffer.length > 0) {
      const batch = client.buffer.splice(0, client.buffer.length);
      for (const frame of batch) {
        if (frame.event.type === 'ball') {
          if (frame.event.seq > lastSentSeq) {
            safeSend(ws, frame.raw);
            lastSentSeq = frame.event.seq;
          }
        } else {
          safeSend(ws, frame.raw);
        }
      }
    }

    // 3. Switch seamlessly to LIVE
    client.state = 'LIVE';
  } catch (err) {
    console.error('[ws] replay error:', err instanceof Error ? err.message : err);
    safeSend(
      ws,
      JSON.stringify({
        type: 'error',
        code: 'REPLAY_FAILED',
        message: 'Failed to replay missed deliveries',
      } satisfies WsServerMessage),
    );
    ws.close(1011, 'replay failed');
  }
}

export function attachWebSocketHub(server: HttpServer): void {
  if (wss) return;

  wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss!.handleUpgrade(req, socket, head, (ws) => {
      wss!.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    void handleConnection(ws, req);
  });

  // Subscribe to Redis / local bus for cross-instance fan-out
  unsubscribePubSub = pubsub.subscribe(broadcastToLocalRoom);

  // Forward committed ball events onto PubSubBus immediately (never blocked by AI!)
  unsubscribeBalls = onBallRecorded((result) => {
    const matchId = result.ball.matchId;
    if (result.matchResetCycle !== null) {
      void pubsub.publish(matchId, {
        type: 'match_reset',
        matchId,
        newCycle: result.matchResetCycle,
      });
    }
    void pubsub.publish(matchId, result.ball);

    // Score predictions automatically when an over finishes (or innings ends mid-over)
    const overToScore =
      result.completedOver ??
      (result.inningsEnded !== null
        ? { innings: result.inningsEnded, over: result.ball.over }
        : null);

    if (overToScore) {
      void scoreOver(matchId, result.ball.cycle, overToScore.innings, overToScore.over)
        .then((scored) =>
          pubsub.publish(matchId, {
            type: 'leaderboard_update',
            matchId,
            innings: scored.innings,
            over: scored.over,
            actualRuns: scored.actualRuns,
            actualBucket: scored.actualBucket,
            leaderboard: scored.leaderboard,
          }),
        )
        .catch((err) => {
          console.error('[predictions] auto-score failed:', err instanceof Error ? err.message : err);
        });
    }

    // Async non-blocking commentary (M6a) — fires strictly AFTER live ball publish!
    void generateAndPublishCommentary(result.ball, getConnectedClientCount(matchId)).catch(
      (err) => {
        console.error('[commentary] async generation failed:', err instanceof Error ? err.message : err);
      },
    );

    // Bonus B1: Async Web Push notification on wickets (never blocks live feed!)
    if (result.ball.isWicket) {
      void notifyWicket(result.ball).catch((err) => {
        console.error('[push] wicket notification failed:', err instanceof Error ? err.message : err);
      });
    }

    // G2: Async innings summary with 3 grounded highlights when innings ends
    if (result.inningsEnded !== null) {
      void generateAndPublishInningsSummary(
        matchId,
        result.ball.cycle,
        result.inningsEnded,
      ).catch((err) => {
        console.error('[summary] async generation failed:', err instanceof Error ? err.message : err);
      });
    }
  });

  // Ping/pong keep-alive & zombie socket cleanup
  heartbeatTimer = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          removeFromRoom(client);
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  console.log(`[ws-hub] WebSocket hub mounted at /ws (pubsub=${pubsub.mode})`);
}

export async function closeWebSocketHub(): Promise<void> {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  unsubscribePubSub?.();
  unsubscribePubSub = null;
  unsubscribeBalls?.();
  unsubscribeBalls = null;

  if (wss) {
    for (const client of wss.clients) {
      client.close(1001, 'server shutting down');
    }
    await new Promise<void>((resolve) => wss!.close(() => resolve()));
    wss = null;
  }

  rooms.clear();
  await pubsub.close();
}
