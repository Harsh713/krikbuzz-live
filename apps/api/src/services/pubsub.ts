import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import type { WsServerMessage } from '@krikbuzz/shared';
import { env } from '../config/env.js';

export type PubSubHandler = (matchId: string, event: WsServerMessage) => void;

export interface PubSubBus {
  readonly mode: 'local' | 'redis';
  publish(matchId: string, event: WsServerMessage): Promise<void>;
  subscribe(handler: PubSubHandler): () => void;
  acquireSimulatorLock(lockKey: string, ttlMs: number): Promise<boolean>;
  close(): Promise<void>;
}

const CHANNEL_PREFIX = 'match:';

/**
 * Zero-dependency in-process event bus (default when REDIS_URL is unset).
 * Saves 100% of Upstash/Redis commands during local single-node dev.
 */
class LocalEventBus implements PubSubBus {
  readonly mode = 'local' as const;
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(0);
  }

  async publish(matchId: string, event: WsServerMessage): Promise<void> {
    this.emitter.emit('event', matchId, event);
  }

  subscribe(handler: PubSubHandler): () => void {
    this.emitter.on('event', handler);
    return () => {
      this.emitter.off('event', handler);
    };
  }

  async acquireSimulatorLock(_lockKey: string, _ttlMs: number): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.emitter.removeAllListeners();
  }
}

const RENEW_OR_ACQUIRE_LUA = `
local current = redis.call("GET", KEYS[1])
if not current then
  redis.call("SET", KEYS[1], ARGV[1], "PX", ARGV[2])
  return 1
elseif current == ARGV[1] then
  redis.call("PEXPIRE", KEYS[1], ARGV[2])
  return 1
else
  return 0
end
`;

/**
 * Redis Pub/Sub bus for G1 horizontal scaling across 2+ API/WS instances.
 * Uses dedicated publisher + subscriber connections and atomic Lua leader lock.
 */
class RedisPubSubBus implements PubSubBus {
  readonly mode = 'redis' as const;
  private readonly instanceId = randomUUID();
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly handlers = new Set<PubSubHandler>();
  private readyPromise: Promise<void>;

  constructor(redisUrl: string) {
    this.pub = new Redis(redisUrl, { maxRetriesPerRequest: 3 });
    this.sub = new Redis(redisUrl, { maxRetriesPerRequest: 3 });

    this.sub.on('pmessage', (_pattern, channel, rawMessage) => {
      if (!channel.startsWith(CHANNEL_PREFIX)) return;
      const matchId = channel.slice(CHANNEL_PREFIX.length);
      try {
        const event = JSON.parse(rawMessage) as WsServerMessage;
        for (const handler of this.handlers) {
          handler(matchId, event);
        }
      } catch (err) {
        console.error('[pubsub] failed to parse Redis message:', err);
      }
    });

    this.pub.on('error', (err) => console.error('[pubsub:pub] redis error:', err.message));
    this.sub.on('error', (err) => console.error('[pubsub:sub] redis error:', err.message));

    this.readyPromise = this.sub.psubscribe(`${CHANNEL_PREFIX}*`).then(() => {
      console.log(`[pubsub] Redis subscribed to ${CHANNEL_PREFIX}* (instance ${this.instanceId.slice(0, 8)})`);
    });
  }

  async publish(matchId: string, event: WsServerMessage): Promise<void> {
    await this.readyPromise;
    await this.pub.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(event));
  }

  subscribe(handler: PubSubHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  async acquireSimulatorLock(lockKey: string, ttlMs: number): Promise<boolean> {
    try {
      const result = await this.pub.eval(
        RENEW_OR_ACQUIRE_LUA,
        1,
        lockKey,
        this.instanceId,
        String(ttlMs),
      );
      return result === 1;
    } catch (err) {
      console.error('[pubsub] simulator lock error:', err instanceof Error ? err.message : err);
      return false;
    }
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}

export const pubsub: PubSubBus = env.REDIS_URL
  ? new RedisPubSubBus(env.REDIS_URL)
  : new LocalEventBus();
