import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import {
  buildScoreboard,
  formatOvers,
  getBallPosition,
  getOverNumber,
  isLegalDelivery,
  type BallEvent,
  type ExtraType,
  type Scoreboard,
  type SimulateInput,
  type WicketType,
} from '@krikbuzz/shared';
import { db } from '../db/index.js';
import { balls, matches } from '../db/schema.js';
import { AppError } from './auth.service.js';

const TEAM_ROSTERS: Record<string, { batters: string[]; bowlers: string[] }> = {
  India: {
    batters: [
      'R. Sharma',
      'Y. Jaiswal',
      'V. Kohli',
      'S. Yadav',
      'R. Pant',
      'H. Pandya',
      'R. Jadeja',
      'A. Patel',
      'K. Yadav',
      'J. Bumrah',
      'M. Siraj',
    ],
    bowlers: ['J. Bumrah', 'M. Siraj', 'H. Pandya', 'A. Patel', 'K. Yadav'],
  },
  Australia: {
    batters: [
      'T. Head',
      'D. Warner',
      'M. Marsh',
      'G. Maxwell',
      'M. Stoinis',
      'T. David',
      'M. Wade',
      'P. Cummins',
      'M. Starc',
      'A. Zampa',
      'J. Hazlewood',
    ],
    bowlers: ['M. Starc', 'P. Cummins', 'J. Hazlewood', 'A. Zampa', 'G. Maxwell'],
  },
};

function getRoster(teamName: string) {
  return (
    TEAM_ROSTERS[teamName] ?? {
      batters: [
        `${teamName} Opener 1`,
        `${teamName} Opener 2`,
        `${teamName} #3`,
        `${teamName} #4`,
        `${teamName} #5`,
        `${teamName} #6`,
        `${teamName} #7`,
        `${teamName} #8`,
        `${teamName} #9`,
        `${teamName} #10`,
        `${teamName} #11`,
      ],
      bowlers: [`${teamName} Bowler 1`, `${teamName} Bowler 2`, `${teamName} Bowler 3`],
    }
  );
}

type DeliveryOutcome = NonNullable<SimulateInput>['outcome'];

const WEIGHTED_OUTCOMES: Array<{ outcome: NonNullable<DeliveryOutcome>; weight: number }> = [
  { outcome: '0', weight: 28 },
  { outcome: '1', weight: 30 },
  { outcome: '2', weight: 10 },
  { outcome: '3', weight: 2 },
  { outcome: '4', weight: 11 },
  { outcome: '6', weight: 6 },
  { outcome: 'wicket', weight: 5 },
  { outcome: 'wide', weight: 4 },
  { outcome: 'no_ball', weight: 2 },
  { outcome: 'bye', weight: 1 },
  { outcome: 'leg_bye', weight: 1 },
];

const WICKET_KINDS: WicketType[] = ['bowled', 'caught', 'lbw', 'run_out', 'stumped'];

function pickRandomOutcome(): NonNullable<DeliveryOutcome> {
  const totalWeight = WEIGHTED_OUTCOMES.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const item of WEIGHTED_OUTCOMES) {
    roll -= item.weight;
    if (roll <= 0) return item.outcome;
  }
  return '1';
}

function expandOutcome(outcome: NonNullable<DeliveryOutcome>): {
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType | null;
  isWicket: boolean;
  wicketType: WicketType | null;
} {
  switch (outcome) {
    case '0':
      return { runsBatter: 0, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
    case '1':
      return { runsBatter: 1, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
    case '2':
      return { runsBatter: 2, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
    case '3':
      return { runsBatter: 3, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
    case '4':
      return { runsBatter: 4, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
    case '6':
      return { runsBatter: 6, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
    case 'wicket':
      return {
        runsBatter: 0,
        runsExtras: 0,
        extraType: null,
        isWicket: true,
        wicketType: WICKET_KINDS[Math.floor(Math.random() * WICKET_KINDS.length)],
      };
    case 'wide':
      return {
        runsBatter: 0,
        runsExtras: 1,
        extraType: 'wide',
        isWicket: false,
        wicketType: null,
      };
    case 'no_ball':
      return {
        runsBatter: Math.random() < 0.3 ? 4 : 0,
        runsExtras: 1,
        extraType: 'no_ball',
        isWicket: false,
        wicketType: null,
      };
    case 'bye':
      return { runsBatter: 0, runsExtras: 1, extraType: 'bye', isWicket: false, wicketType: null };
    case 'leg_bye':
      return {
        runsBatter: 0,
        runsExtras: 1,
        extraType: 'leg_bye',
        isWicket: false,
        wicketType: null,
      };
  }
}

export function toBallEvent(row: typeof balls.$inferSelect): BallEvent {
  return {
    type: 'ball',
    seq: row.seq,
    matchId: row.matchId,
    cycle: row.cycle,
    innings: row.innings === 2 ? 2 : 1,
    over: row.overNumber,
    ballInOver: row.ballInOver,
    overLabel: row.overLabel,
    batter: row.batter,
    bowler: row.bowler,
    runsBatter: row.runsBatter,
    runsExtras: row.runsExtras,
    runsTotal: row.runsTotal,
    extraType: (row.extraType as ExtraType | null) ?? null,
    isLegal: row.isLegal,
    isWicket: row.isWicket,
    wicketType: (row.wicketType as WicketType | null) ?? null,
    dismissedPlayer: row.dismissedPlayer,
    commentary: row.commentary,
    scoreboard: {
      runs: row.scoreRuns,
      wickets: row.scoreWickets,
      legalBalls: row.scoreLegalBalls,
      overs: row.scoreOvers,
      runRate: Number(row.scoreRunRate),
    },
    timestamp: row.createdAt.toISOString(),
  };
}

export interface RecordBallResult {
  ball: BallEvent;
  matchStatus: string;
  completedOver: { innings: 1 | 2; over: number } | null;
  inningsEnded: (1 | 2) | null;
  matchResetCycle: number | null;
}

type BallListener = (result: RecordBallResult) => void;
const ballListeners = new Set<BallListener>();

export function onBallRecorded(listener: BallListener): () => void {
  ballListeners.add(listener);
  return () => ballListeners.delete(listener);
}

function pickPlayers(
  battingTeam: string,
  bowlingTeam: string,
  wicketsBefore: number,
  legalBallsBefore: number,
  overNumber: number,
): { batter: string; bowler: string } {
  const { batters } = getRoster(battingTeam);
  const { bowlers } = getRoster(bowlingTeam);
  const strikerOffset = legalBallsBefore % 2 === 0 ? 0 : 1;
  const batterIdx = Math.min(batters.length - 1, wicketsBefore + strikerOffset);
  const bowlerIdx = (overNumber - 1) % bowlers.length;
  return {
    batter: batters[batterIdx],
    bowler: bowlers[bowlerIdx],
  };
}

export async function recordBall(
  matchId: string,
  forcedOutcome?: DeliveryOutcome,
): Promise<RecordBallResult> {
  const result = await db.transaction(async (tx) => {
    // Row-level lock guarantees strictly gapless, monotonic seq even under concurrent simulator + admin calls
    const lockRows = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .for('update');

    const match = lockRows[0];
    if (!match) {
      throw new AppError(404, `Match '${matchId}' not found`);
    }

    let cycle = match.currentCycle;
    let innings: 1 | 2 = match.currentInnings === 2 ? 2 : 1;
    let battingTeam = match.battingTeam;
    let bowlingTeam = match.bowlingTeam;
    let targetRuns = match.targetRuns;
    let winner = match.winner;
    let status = match.status;
    let matchResetCycle: number | null = null;

    // Seamless transitions before bowling the next ball
    if (status === 'innings_break') {
      innings = 2;
      battingTeam = match.teamB;
      bowlingTeam = match.teamA;
      status = 'live';
    } else if (status === 'completed') {
      // CRITICAL: Increment cycle for a fresh game, NEVER reset lastSeq!
      cycle = match.currentCycle + 1;
      innings = 1;
      battingTeam = match.teamA;
      bowlingTeam = match.teamB;
      targetRuns = null;
      winner = null;
      status = 'live';
      matchResetCycle = cycle;
    }

    // Fetch current innings totals from last ball of this (cycle, innings)
    const [lastInningsBall] = await tx
      .select()
      .from(balls)
      .where(
        and(eq(balls.matchId, matchId), eq(balls.cycle, cycle), eq(balls.innings, innings)),
      )
      .orderBy(desc(balls.seq))
      .limit(1);

    const runsBefore = lastInningsBall?.scoreRuns ?? 0;
    const wicketsBefore = lastInningsBall?.scoreWickets ?? 0;
    const legalBallsBefore = lastInningsBall?.scoreLegalBalls ?? 0;

    const outcomeKey = forcedOutcome ?? pickRandomOutcome();
    const delivery = expandOutcome(outcomeKey);
    const isLegal = isLegalDelivery(delivery.extraType);
    const pos = getBallPosition(legalBallsBefore, isLegal);
    const players = pickPlayers(battingTeam, bowlingTeam, wicketsBefore, legalBallsBefore, pos.overNumber);

    const runsTotal = delivery.runsBatter + delivery.runsExtras;
    const scoreRuns = runsBefore + runsTotal;
    const scoreWickets = Math.min(10, wicketsBefore + (delivery.isWicket ? 1 : 0));
    const scoreLegalBalls = legalBallsBefore + (isLegal ? 1 : 0);
    const scoreboard = buildScoreboard(scoreRuns, scoreWickets, scoreLegalBalls);

    const nextSeq = match.lastSeq + 1;

    const [inserted] = await tx
      .insert(balls)
      .values({
        matchId,
        seq: nextSeq,
        cycle,
        innings,
        overNumber: pos.overNumber,
        ballInOver: pos.ballInOver,
        overLabel: pos.overLabel,
        batter: players.batter,
        bowler: players.bowler,
        runsBatter: delivery.runsBatter,
        runsExtras: delivery.runsExtras,
        runsTotal,
        extraType: delivery.extraType,
        isLegal,
        isWicket: delivery.isWicket,
        wicketType: delivery.wicketType,
        dismissedPlayer: delivery.isWicket ? players.batter : null,
        commentary: null, // Generated asynchronously in Phase 6 (never blocks live feed!)
        scoreRuns: scoreboard.runs,
        scoreWickets: scoreboard.wickets,
        scoreLegalBalls: scoreboard.legalBalls,
        scoreOvers: scoreboard.overs,
        scoreRunRate: scoreboard.runRate.toFixed(2),
      })
      .returning();

    const maxLegalBalls = match.oversPerSide * 6;
    const allOut = scoreWickets >= 10;
    const oversComplete = scoreLegalBalls >= maxLegalBalls;
    const targetChased = innings === 2 && targetRuns !== null && scoreRuns >= targetRuns;

    let inningsEnded: (1 | 2) | null = null;
    if (allOut || oversComplete || targetChased) {
      inningsEnded = innings;
      if (innings === 1) {
        targetRuns = scoreRuns + 1;
        status = 'innings_break';
      } else {
        status = 'completed';
        if (targetRuns !== null) {
          if (scoreRuns >= targetRuns) {
            winner = battingTeam;
          } else if (scoreRuns === targetRuns - 1) {
            winner = 'Tie';
          } else {
            winner = bowlingTeam;
          }
        }
      }
    }

    await tx
      .update(matches)
      .set({
        currentCycle: cycle,
        currentInnings: innings,
        lastSeq: nextSeq,
        battingTeam,
        bowlingTeam,
        targetRuns,
        winner,
        status,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, matchId));

    const completedOver =
      isLegal && scoreLegalBalls > 0 && scoreLegalBalls % 6 === 0
        ? { innings, over: pos.overNumber }
        : null;

    return {
      ball: toBallEvent(inserted),
      matchStatus: status,
      completedOver,
      inningsEnded,
      matchResetCycle,
    };
  });

  // Notify in-process listeners AFTER transaction commit
  for (const listener of ballListeners) {
    try {
      listener(result);
    } catch (err) {
      console.error('[match] ball listener error:', err);
    }
  }

  return result;
}

export interface MatchSummary {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversPerSide: number;
  status: string;
  currentCycle: number;
  currentInnings: number;
  lastSeq: number;
  battingTeam: string;
  bowlingTeam: string;
  targetRuns: number | null;
  winner: string | null;
  nextPredictionOver: number;
  scoreboard: Scoreboard;
}

async function buildMatchSummary(match: typeof matches.$inferSelect): Promise<MatchSummary> {
  const [latestBall] = await db
    .select()
    .from(balls)
    .where(
      and(
        eq(balls.matchId, match.id),
        eq(balls.cycle, match.currentCycle),
        eq(balls.innings, match.currentInnings),
      ),
    )
    .orderBy(desc(balls.seq))
    .limit(1);

  const scoreboard: Scoreboard = latestBall
    ? {
        runs: latestBall.scoreRuns,
        wickets: latestBall.scoreWickets,
        legalBalls: latestBall.scoreLegalBalls,
        overs: latestBall.scoreOvers,
        runRate: Number(latestBall.scoreRunRate),
      }
    : buildScoreboard(0, 0, 0);

  // Next unlocked prediction over:
  // - If innings_break, upcoming innings 2 starts at over 1
  // - If no ball yet, over 1 is open
  // - Otherwise, if an over just ended (legal ball % 6 === 0 && ballInOver === 6), that next over is open; else currentOver + 1
  const nextPredictionOver =
    match.status === 'innings_break' || match.status === 'completed' || !latestBall
      ? 1
      : latestBall.ballInOver === 6
        ? getOverNumber(latestBall.scoreLegalBalls)
        : getOverNumber(latestBall.scoreLegalBalls) + 1;

  return {
    id: match.id,
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    oversPerSide: match.oversPerSide,
    status: match.status,
    currentCycle: match.currentCycle,
    currentInnings: match.currentInnings,
    lastSeq: match.lastSeq,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    targetRuns: match.targetRuns,
    winner: match.winner,
    nextPredictionOver,
    scoreboard,
  };
}

export async function listMatches(): Promise<MatchSummary[]> {
  const rows = await db.select().from(matches).orderBy(asc(matches.createdAt));
  return Promise.all(rows.map(buildMatchSummary));
}

export async function getMatchDetail(matchId: string) {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`);
  }

  const summary = await buildMatchSummary(match);
  const recentRows = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.cycle, match.currentCycle)))
    .orderBy(desc(balls.seq))
    .limit(40);

  return {
    match: summary,
    recentBalls: recentRows.reverse().map(toBallEvent),
  };
}

export async function getBallsSince(matchId: string, since: number): Promise<BallEvent[]> {
  const [match] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`);
  }

  const rows = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, matchId), gt(balls.seq, since)))
    .orderBy(asc(balls.seq));

  return rows.map(toBallEvent);
}

export async function getMatchStatus(matchId: string): Promise<string | null> {
  const [row] = await db
    .select({ status: matches.status })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  return row?.status ?? null;
}

export async function ensureDemoMatchExists(): Promise<void> {
  const [existing] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.id, 'demo'))
    .limit(1);

  if (!existing) {
    await db
      .insert(matches)
      .values({
        id: 'demo',
        title: 'India vs Australia — Live Demo T5',
        teamA: 'India',
        teamB: 'Australia',
        oversPerSide: 5,
        status: 'live',
        currentCycle: 1,
        currentInnings: 1,
        lastSeq: 0,
        battingTeam: 'India',
        bowlingTeam: 'Australia',
      })
      .onConflictDoNothing();
  }
}

export { formatOvers, sql };
