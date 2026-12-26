import {
  PREDICTION_BUCKETS,
  PREDICTION_POINTS_ADJACENT,
  PREDICTION_POINTS_EXACT,
  type ExtraType,
  type PredictionBucket,
} from './constants.js';
import type { Scoreboard } from './types.js';

export function isLegalDelivery(extraType: ExtraType | null): boolean {
  return extraType !== 'wide' && extraType !== 'no_ball';
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completed = Math.floor(safeBalls / 6);
  const inOver = safeBalls % 6;
  return `${completed}.${inOver}`;
}

/**
 * Run rate MUST use fractional overs (legalBalls / 6), NEVER the display string "2.2".
 */
export function computeRunRate(totalRuns: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number((totalRuns / (legalBalls / 6)).toFixed(2));
}

/**
 * 1-indexed over number (Over 1 = balls 0.1..0.6, Over 2 = balls 1.1..1.6).
 * Even a wide/no-ball bowled when completedLegalBalls === 6 belongs to Over 2.
 */
export function getOverNumber(completedLegalBallsBefore: number): number {
  return Math.floor(Math.max(0, completedLegalBallsBefore) / 6) + 1;
}

/**
 * Computes ballInOver (0..6) and display label for a single delivery.
 * - First legal ball of Over 1: ballInOver = 1, overLabel = "0.1"
 * - 6th legal ball of Over 1:   ballInOver = 6, overLabel = "0.6" (scoreOvers = "1.0")
 * - Wide before 1st legal ball: ballInOver = 0, overLabel = "0.0"
 */
export function getBallPosition(
  completedLegalBallsBefore: number,
  isLegal: boolean,
): { overNumber: number; ballInOver: number; overLabel: string } {
  const safeBefore = Math.max(0, completedLegalBallsBefore);
  const overIndex = Math.floor(safeBefore / 6); // 0-indexed for label prefix
  const ballsInCurrentOverBefore = safeBefore % 6;
  const ballInOver = isLegal ? ballsInCurrentOverBefore + 1 : ballsInCurrentOverBefore;

  return {
    overNumber: overIndex + 1,
    ballInOver,
    overLabel: `${overIndex}.${ballInOver}`,
  };
}

export function buildScoreboard(runs: number, wickets: number, legalBalls: number): Scoreboard {
  return {
    runs: Math.max(0, runs),
    wickets: Math.min(10, Math.max(0, wickets)),
    legalBalls: Math.max(0, legalBalls),
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
  };
}

export function getPredictionBucket(runsInOver: number): PredictionBucket {
  if (runsInOver <= 5) return '0-5';
  if (runsInOver <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actual: PredictionBucket): number {
  const predIdx = PREDICTION_BUCKETS.indexOf(predicted);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actual);
  const distance = Math.abs(predIdx - actualIdx);
  if (distance === 0) return PREDICTION_POINTS_EXACT;
  if (distance === 1) return PREDICTION_POINTS_ADJACENT;
  return 0;
}
