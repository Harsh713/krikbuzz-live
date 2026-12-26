import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  getPredictionBucket,
  scorePrediction,
  type CreatePredictionInput,
  type LeaderboardEntry,
  type PredictionBucket,
} from '@krikbuzz/shared';
import { db } from '../db/index.js';
import { balls, matches, predictions, users } from '../db/schema.js';
import { AppError } from './auth.service.js';

function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: string; cause?: { code?: string } };
  return rec.code === '23505' || rec.cause?.code === '23505';
}

export interface PredictionDto {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number | null;
  scoredAt: string | null;
  createdAt: string;
}

function toPredictionDto(row: typeof predictions.$inferSelect): PredictionDto {
  return {
    id: row.id,
    matchId: row.matchId,
    cycle: row.cycle,
    innings: row.innings === 2 ? 2 : 1,
    over: row.overNumber,
    bucket: row.bucket as PredictionBucket,
    actualRuns: row.actualRuns,
    actualBucket: (row.actualBucket as PredictionBucket | null) ?? null,
    points: row.points,
    scoredAt: row.scoredAt ? row.scoredAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createPrediction(
  matchId: string,
  userId: string,
  input: CreatePredictionInput,
): Promise<PredictionDto> {
  try {
    return await db.transaction(async (tx) => {
      // Lock the SAME match row as recordBall() so locking races are strictly serialized
      const [match] = await tx
        .select()
        .from(matches)
        .where(eq(matches.id, matchId))
        .for('update');

      if (!match) {
        throw new AppError(404, `Match '${matchId}' not found`);
      }

      if (input.over > match.oversPerSide) {
        throw new AppError(
          400,
          `Over must be between 1 and ${match.oversPerSide} for this match`,
        );
      }

      if (match.status === 'completed') {
        throw new AppError(409, 'Match has completed; predictions are closed');
      }

      if (input.innings < match.currentInnings) {
        throw new AppError(409, `Innings ${input.innings} has already ended`);
      }

      if (input.innings === match.currentInnings && match.status === 'innings_break') {
        throw new AppError(409, `Innings ${input.innings} has already ended`);
      }

      // Check if ANY ball (including wide/no-ball) has already been bowled in (cycle, innings, over)
      const [startedBall] = await tx
        .select({ id: balls.id })
        .from(balls)
        .where(
          and(
            eq(balls.matchId, matchId),
            eq(balls.cycle, match.currentCycle),
            eq(balls.innings, input.innings),
            eq(balls.overNumber, input.over),
          ),
        )
        .limit(1);

      if (startedBall) {
        throw new AppError(
          409,
          `Predictions for innings ${input.innings}, over ${input.over} are locked (over already started)`,
        );
      }

      const [created] = await tx
        .insert(predictions)
        .values({
          matchId,
          cycle: match.currentCycle,
          userId,
          innings: input.innings,
          overNumber: input.over,
          bucket: input.bucket,
        })
        .returning();

      return toPredictionDto(created);
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isPgUniqueViolation(err)) {
      throw new AppError(409, 'You have already submitted a prediction for this over');
    }
    throw err;
  }
}

export async function getUserPredictions(
  matchId: string,
  userId: string,
): Promise<PredictionDto[]> {
  const [match] = await db
    .select({ id: matches.id, currentCycle: matches.currentCycle })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`);
  }

  const rows = await db
    .select()
    .from(predictions)
    .where(
      and(
        eq(predictions.matchId, matchId),
        eq(predictions.cycle, match.currentCycle),
        eq(predictions.userId, userId),
      ),
    )
    .orderBy(asc(predictions.innings), asc(predictions.overNumber));

  return rows.map(toPredictionDto);
}

export async function getLeaderboard(matchId: string, cycleOverride?: number): Promise<LeaderboardEntry[]> {
  let cycle = cycleOverride;
  if (cycle === undefined) {
    const [match] = await db
      .select({ id: matches.id, currentCycle: matches.currentCycle })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);

    if (!match) {
      throw new AppError(404, `Match '${matchId}' not found`);
    }
    cycle = match.currentCycle;
  }

  const rows = await db
    .select({
      userId: predictions.userId,
      name: users.name,
      points: sql<number>`COALESCE(SUM(${predictions.points}), 0)::int`,
      predictionsCount: sql<number>`COUNT(*)::int`,
      exactHits: sql<number>`SUM(CASE WHEN ${predictions.points} = 10 THEN 1 ELSE 0 END)::int`,
      firstCreatedAt: sql<Date>`MIN(${predictions.createdAt})`,
    })
    .from(predictions)
    .innerJoin(users, eq(predictions.userId, users.id))
    .where(and(eq(predictions.matchId, matchId), eq(predictions.cycle, cycle)))
    .groupBy(predictions.userId, users.name)
    .orderBy(
      desc(sql`COALESCE(SUM(${predictions.points}), 0)`),
      desc(sql`SUM(CASE WHEN ${predictions.points} = 10 THEN 1 ELSE 0 END)`),
      asc(sql`MIN(${predictions.createdAt})`),
    );

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row.userId,
    name: row.name,
    points: Number(row.points),
    predictionsCount: Number(row.predictionsCount),
    exactHits: Number(row.exactHits),
  }));
}

export interface ScoreOverResult {
  innings: 1 | 2;
  over: number;
  actualRuns: number;
  actualBucket: PredictionBucket;
  scoredCount: number;
  leaderboard: LeaderboardEntry[];
}

/**
 * Idempotently scores all unscored predictions for a completed over.
 * Calling this multiple times for the same over NEVER double-awards points.
 */
export async function scoreOver(
  matchId: string,
  cycle: number,
  innings: 1 | 2,
  overNumber: number,
): Promise<ScoreOverResult> {
  const outcome = await db.transaction(async (tx) => {
    const [sumRow] = await tx
      .select({
        total: sql<number>`COALESCE(SUM(${balls.runsTotal}), 0)::int`,
      })
      .from(balls)
      .where(
        and(
          eq(balls.matchId, matchId),
          eq(balls.cycle, cycle),
          eq(balls.innings, innings),
          eq(balls.overNumber, overNumber),
        ),
      );

    const actualRuns = Number(sumRow?.total ?? 0);
    const actualBucket = getPredictionBucket(actualRuns);

    const pending = await tx
      .select()
      .from(predictions)
      .where(
        and(
          eq(predictions.matchId, matchId),
          eq(predictions.cycle, cycle),
          eq(predictions.innings, innings),
          eq(predictions.overNumber, overNumber),
          isNull(predictions.scoredAt),
        ),
      );

    const now = new Date();
    for (const pred of pending) {
      const points = scorePrediction(pred.bucket as PredictionBucket, actualBucket);
      await tx
        .update(predictions)
        .set({
          actualRuns,
          actualBucket,
          points,
          scoredAt: now,
        })
        .where(and(eq(predictions.id, pred.id), isNull(predictions.scoredAt)));
    }

    return { actualRuns, actualBucket, scoredCount: pending.length };
  });

  const leaderboard = await getLeaderboard(matchId, cycle);
  return {
    innings,
    over: overNumber,
    actualRuns: outcome.actualRuns,
    actualBucket: outcome.actualBucket,
    scoredCount: outcome.scoredCount,
    leaderboard,
  };
}
