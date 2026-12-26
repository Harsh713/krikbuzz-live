import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

// Local sliding-window buckets (default when REDIS_URL is unset; 0 Redis command usage)
const localWindows = new Map<string, number[]>();

// Atomic Redis sliding-window script (active when REDIS_URL is set for multi-instance G1)
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local max_count = tonumber(ARGV[3])
local member = ARGV[4]

redis.call("ZREMRANGEBYSCORE", key, 0, now - window_ms)
local count = redis.call("ZCARD", key)

if count >= max_count then
  local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
  local retry_ms = 1000
  if oldest[2] then
    retry_ms = math.max(1000, window_ms - (now - tonumber(oldest[2])))
  end
  return {0, 0, math.ceil(retry_ms / 1000)}
end

redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, window_ms)
return {1, max_count - count - 1, 0}
`;

let redisClient: Redis | null = null;
if (env.REDIS_URL) {
  redisClient = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 });
  redisClient.on('error', (err) => console.error('[rate-limit] redis error:', err.message));
}

export async function checkSlidingWindowLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;

  if (redisClient) {
    try {
      const member = `${now}-${Math.random().toString(36).slice(2, 10)}`;
      const res = (await redisClient.eval(
        SLIDING_WINDOW_LUA,
        1,
        `rl:${bucketKey}`,
        String(now),
        String(windowMs),
        String(maxRequests),
        member,
      )) as [number, number, number];

      return {
        allowed: res[0] === 1,
        remaining: res[1],
        retryAfterSeconds: res[2],
      };
    } catch (err) {
      console.warn('[rate-limit] Redis fallback to local:', err instanceof Error ? err.message : err);
    }
  }

  const cutoff = now - windowMs;
  const timestamps = (localWindows.get(bucketKey) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    const retryMs = Math.max(1000, windowMs - (now - timestamps[0]));
    localWindows.set(bucketKey, timestamps);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryMs / 1000),
    };
  }

  timestamps.push(now);
  localWindows.set(bucketKey, timestamps);

  // Light cleanup so map doesn't grow unboundedly over weeks
  if (localWindows.size > 10_000) {
    for (const [k, list] of localWindows.entries()) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) localWindows.delete(k);
      else localWindows.set(k, fresh);
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - timestamps.length),
    retryAfterSeconds: 0,
  };
}

export async function closeRateLimiter(): Promise<void> {
  if (redisClient) {
    await redisClient.quit().catch(() => undefined);
    redisClient = null;
  }
}
