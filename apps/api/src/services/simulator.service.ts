import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { ensureDemoMatchExists, recordBall } from './match.service.js';
import { pubsub } from './pubsub.js';

const NORMAL_INTERVAL_MS = 2500; // <= 3000 ms requirement (M2)
const INNINGS_BREAK_PAUSE_MS = 4000;
const MATCH_RESET_PAUSE_MS = 6000;
const SIMULATOR_LOCK_KEY = `lock:simulator:${DEMO_MATCH_ID}`;
const SIMULATOR_LOCK_TTL_MS = 10_000;

let timer: NodeJS.Timeout | null = null;
let running = false;

async function tick(): Promise<void> {
  if (!running) return;

  let nextDelayMs = NORMAL_INTERVAL_MS;
  try {
    // Leader lock ensures only 1 instance emits balls when scaled across 2+ instances (G1)
    const isLeader = await pubsub.acquireSimulatorLock(SIMULATOR_LOCK_KEY, SIMULATOR_LOCK_TTL_MS);
    if (isLeader) {
      const result = await recordBall(DEMO_MATCH_ID);
      if (result.matchStatus === 'innings_break') {
        nextDelayMs = INNINGS_BREAK_PAUSE_MS;
      } else if (result.matchStatus === 'completed') {
        nextDelayMs = MATCH_RESET_PAUSE_MS;
      }
    }
  } catch (err) {
    console.error('[simulator] tick failed:', err instanceof Error ? err.message : err);
    nextDelayMs = NORMAL_INTERVAL_MS;
  }

  if (running) {
    timer = setTimeout(() => void tick(), nextDelayMs);
  }
}

export async function startDemoSimulator(): Promise<void> {
  if (running) return;
  await ensureDemoMatchExists();
  running = true;
  console.log(`[simulator] Always-live '${DEMO_MATCH_ID}' simulator started (${NORMAL_INTERVAL_MS}ms cadence)`);
  timer = setTimeout(() => void tick(), NORMAL_INTERVAL_MS);
}

export function stopDemoSimulator(): void {
  running = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}
