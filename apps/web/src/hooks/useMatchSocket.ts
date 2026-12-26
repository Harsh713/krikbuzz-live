'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { WsServerMessage } from '@krikbuzz/shared';
import { api } from '@/lib/api';
import { WS_URL } from '@/lib/config';
import type {
  BallEvent,
  ChatMessage,
  InningsSummaryDto,
  LeaderboardEntry,
  MatchSummary,
} from '@/lib/types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface CachedSnapshot {
  match: MatchSummary;
  balls: BallEvent[];
  lastSeq: number;
}

const MAX_RETAINED_BALLS = 80;

function cacheKey(matchId: string) {
  return `krikbuzz:cache:${matchId}`;
}

export function useMatchSocket(matchId: string) {
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summaries, setSummaries] = useState<InningsSummaryDto[]>([]);
  const [lastOverBanner, setLastOverBanner] = useState<{
    innings: 1 | 2;
    over: number;
    actualRuns: number;
    actualBucket: string;
  } | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const ballsMapRef = useRef<Map<number, BallEvent>>(new Map());
  const lastSeqRef = useRef<number>(0);
  const currentCycleRef = useRef<number>(1);
  const activeWsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistCache = useCallback(
    (nextMatch: MatchSummary | null, sortedBalls: BallEvent[]) => {
      if (!nextMatch) return;
      try {
        const payload: CachedSnapshot = {
          match: nextMatch,
          balls: sortedBalls.slice(-30),
          lastSeq: lastSeqRef.current,
        };
        localStorage.setItem(cacheKey(matchId), JSON.stringify(payload));
      } catch {
        // Ignore storage quota errors
      }
    },
    [matchId],
  );

  const applyBall = useCallback((ball: BallEvent) => {
    // If demo looped to a new cycle, reset visible ball list while keeping lastSeq monotonic!
    if (ball.cycle > currentCycleRef.current) {
      currentCycleRef.current = ball.cycle;
      ballsMapRef.current.clear();
    }

    ballsMapRef.current.set(ball.seq, ball);
    if (ball.seq > lastSeqRef.current) {
      lastSeqRef.current = ball.seq;
    }

    const sorted = [...ballsMapRef.current.values()]
      .sort((a, b) => a.seq - b.seq)
      .slice(-MAX_RETAINED_BALLS);

    setBalls(sorted);

    // Derive nextPredictionOver directly from the ball event so UI updates instantly
    const nextPredOver =
      ball.ballInOver === 6 ? Math.floor(ball.scoreboard.legalBalls / 6) + 1 : ball.over + 1;

    setMatch((prev) => {
      if (!prev) return prev;
      const updated: MatchSummary = {
        ...prev,
        currentCycle: ball.cycle,
        currentInnings: ball.innings,
        lastSeq: Math.max(prev.lastSeq, ball.seq),
        nextPredictionOver: nextPredOver,
        scoreboard: ball.scoreboard,
        status: 'live',
      };
      persistCache(updated, sorted);
      return updated;
    });
  }, [persistCache]);

  const healGap = useCallback(
    async (sinceSeq: number) => {
      try {
        const { balls: missed } = await api.getBallsSince(matchId, sinceSeq);
        for (const b of missed) {
          applyBall(b);
        }
      } catch {
        // Silent retry on next reconnect
      }
    },
    [matchId, applyBall],
  );

  const refreshMatchMeta = useCallback(async () => {
    try {
      const detail = await api.getMatchDetail(matchId);
      setMatch(detail.match);
      currentCycleRef.current = detail.match.currentCycle;
      if (detail.match.lastSeq > lastSeqRef.current) {
        lastSeqRef.current = detail.match.lastSeq;
      }
    } catch {
      // Ignore transient failure
    }
  }, [matchId]);

  useEffect(() => {
    // Per-effect cancellation flag prevents React Strict Mode double-mount race conditions
    // (a shared ref gets flipped back to false by mount #2 before mount #1's hydrate().then() fires!)
    let cancelled = false;

    // 1. Hydrate from offline localStorage cache immediately (Bonus B2!)
    try {
      const raw = localStorage.getItem(cacheKey(matchId));
      if (raw) {
        const cached = JSON.parse(raw) as CachedSnapshot;
        if (cached.match) setMatch(cached.match);
        if (Array.isArray(cached.balls)) {
          for (const b of cached.balls) {
            ballsMapRef.current.set(b.seq, b);
          }
          setBalls(cached.balls);
        }
        if (typeof cached.lastSeq === 'number') {
          lastSeqRef.current = cached.lastSeq;
        }
        if (cached.match?.currentCycle) {
          currentCycleRef.current = cached.match.currentCycle;
        }
        setLoading(false);
      }
    } catch {
      // Ignore corrupt cache
    }

    // 2. Fetch fresh snapshot from REST API
    const hydrate = async () => {
      try {
        const [detail, lb, chatRes, sumRes] = await Promise.all([
          api.getMatchDetail(matchId),
          api.getLeaderboard(matchId),
          api.getChat(matchId),
          api.getSummaries(matchId),
        ]);

        if (cancelled) return;

        currentCycleRef.current = detail.match.currentCycle;
        ballsMapRef.current.clear();
        for (const b of detail.recentBalls) {
          ballsMapRef.current.set(b.seq, b);
          if (b.seq > lastSeqRef.current) lastSeqRef.current = b.seq;
        }
        const sorted = [...ballsMapRef.current.values()].sort((a, b) => a.seq - b.seq);
        if (detail.match.lastSeq > lastSeqRef.current) {
          lastSeqRef.current = detail.match.lastSeq;
        }

        setMatch(detail.match);
        setBalls(sorted);
        setLeaderboard(lb.leaderboard);
        setChat(chatRes.messages);
        setSummaries(sumRes.summaries);
        persistCache(detail.match, sorted);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to reach Krikbuzz Live server.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    const connectWs = () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionState('offline');
        return;
      }

      if (activeWsRef.current) {
        const prev = activeWsRef.current;
        activeWsRef.current = null;
        prev.close();
      }

      const since = lastSeqRef.current;
      const ws = new WebSocket(
        `${WS_URL}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`,
      );
      activeWsRef.current = ws;

      ws.onopen = () => {
        if (cancelled || activeWsRef.current !== ws) return;
        reconnectAttemptRef.current = 0;
        setConnectionState('live');
      };

      ws.onmessage = (event) => {
        if (cancelled || activeWsRef.current !== ws) return;
        let msg: WsServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as WsServerMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'ball': {
            const prevSeq = lastSeqRef.current;
            // Gap detector safety net
            if (prevSeq > 0 && msg.seq > prevSeq + 1) {
              void healGap(prevSeq);
            }
            applyBall(msg);
            if (msg.ballInOver === 6 || msg.isWicket) {
              void refreshMatchMeta();
            }
            break;
          }
          case 'commentary': {
            const existing = ballsMapRef.current.get(msg.seq);
            if (existing) {
              const updatedBall = { ...existing, commentary: msg.commentary };
              ballsMapRef.current.set(msg.seq, updatedBall);
              setBalls([...ballsMapRef.current.values()].sort((a, b) => a.seq - b.seq));
            }
            break;
          }
          case 'chat': {
            setChat((prev) => {
              if (prev.some((m) => m.id === msg.message.id)) return prev;
              return [...prev, msg.message].slice(-120);
            });
            break;
          }
          case 'leaderboard_update': {
            setLeaderboard(msg.leaderboard);
            setLastOverBanner({
              innings: msg.innings,
              over: msg.over,
              actualRuns: msg.actualRuns,
              actualBucket: msg.actualBucket,
            });
            break;
          }
          case 'innings_summary': {
            setSummaries((prev) => {
              if (prev.some((s) => s.cycle === msg.cycle && s.innings === msg.innings)) {
                return prev;
              }
              return [
                ...prev,
                {
                  id: `${msg.cycle}-${msg.innings}`,
                  matchId: msg.matchId,
                  cycle: msg.cycle,
                  innings: msg.innings,
                  summary: msg.summary,
                  highlights: msg.highlights,
                  createdAt: new Date().toISOString(),
                },
              ];
            });
            void refreshMatchMeta();
            break;
          }
          case 'match_reset': {
            currentCycleRef.current = msg.newCycle;
            ballsMapRef.current.clear();
            setBalls([]);
            setLastOverBanner(null);
            setLeaderboard([]);
            void refreshMatchMeta();
            break;
          }
          case 'error': {
            setError(msg.message);
            break;
          }
        }
      };

      ws.onclose = () => {
        if (cancelled || activeWsRef.current !== ws) return;
        activeWsRef.current = null;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setConnectionState('offline');
          return;
        }
        setConnectionState('reconnecting');
        const attempt = reconnectAttemptRef.current++;
        const baseDelay = Math.min(10_000, 500 * 2 ** attempt);
        const jitter = Math.floor(Math.random() * 400);
        reconnectTimerRef.current = setTimeout(connectWs, baseDelay + jitter);
      };

      ws.onerror = () => {
        if (cancelled || activeWsRef.current !== ws) return;
        ws.close();
      };
    };

    const handleOnline = () => {
      reconnectAttemptRef.current = 0;
      setConnectionState('reconnecting');
      void hydrate();
      connectWs();
    };

    const handleOffline = () => {
      setConnectionState('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    void hydrate().then(() => {
      if (!cancelled) connectWs();
    });

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      const ws = activeWsRef.current;
      activeWsRef.current = null;
      ws?.close();
    };
  }, [matchId, applyBall, healGap, persistCache, refreshMatchMeta]);

  return {
    match,
    balls,
    chat,
    leaderboard,
    summaries,
    lastOverBanner,
    connectionState,
    loading,
    error,
    refreshMatchMeta,
    setLeaderboard,
  };
}
