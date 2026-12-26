import { and, asc, eq } from 'drizzle-orm';
import {
  buildScoreboard,
  computeRunRate,
  formatOvers,
  getPredictionBucket,
  type ExtraType,
  type PredictionBucket,
} from '@krikbuzz/shared';
import { db } from '../../db/index.js';
import { balls, matches } from '../../db/schema.js';
import { AppError } from '../auth.service.js';
import { getLeaderboard } from '../predictions.service.js';

export interface BatterStats {
  player: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
}

export interface BowlerStats {
  player: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface OverSummary {
  innings: 1 | 2;
  over: number;
  runs: number;
  wickets: number;
  bucket: PredictionBucket;
}

export interface InningsFactPack {
  innings: 1 | 2;
  team: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  batting: BatterStats[];
  bowling: BowlerStats[];
  oversSummary: OverSummary[];
  topScorer: BatterStats | null;
  topWicketTaker: BowlerStats | null;
}

export interface MatchFactPack {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  oversPerSide: number;
  status: string;
  cycle: number;
  currentInnings: 1 | 2;
  lastSeq: number;
  battingTeam: string;
  bowlingTeam: string;
  targetRuns: number | null;
  winner: string | null;
  innings: InningsFactPack[];
  overallTopScorer: (BatterStats & { innings: 1 | 2; team: string }) | null;
  overallTopWicketTaker: (BowlerStats & { innings: 1 | 2; team: string }) | null;
  lastBall: {
    seq: number;
    innings: 1 | 2;
    overLabel: string;
    batter: string;
    bowler: string;
    runsTotal: number;
    runsBatter: number;
    runsExtras: number;
    extraType: string | null;
    isWicket: boolean;
    wicketType: string | null;
  } | null;
  lastCompletedOver: OverSummary | null;
  leaderboardTop5: Array<{ rank: number; name: string; points: number }>;
}

export function buildInningsFactPack(
  inningsNum: 1 | 2,
  team: string,
  bowlingTeam: string,
  rows: Array<typeof balls.$inferSelect>,
): InningsFactPack {
  const battingMap = new Map<string, BatterStats>();
  const bowlingMap = new Map<string, BowlerStats>();
  const overMap = new Map<number, { runs: number; wickets: number }>();

  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };
  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;

  for (const b of rows) {
    totalRuns = b.scoreRuns;
    totalWickets = b.scoreWickets;
    legalBalls = b.scoreLegalBalls;

    const extraType = b.extraType as ExtraType | null;
    extras.total += b.runsExtras;
    if (extraType === 'wide') extras.wides += b.runsExtras;
    if (extraType === 'no_ball') extras.noBalls += b.runsExtras;
    if (extraType === 'bye') extras.byes += b.runsExtras;
    if (extraType === 'leg_bye') extras.legByes += b.runsExtras;

    // Batting stats (wides do not count as balls faced)
    let batter = battingMap.get(b.batter);
    if (!batter) {
      batter = {
        player: b.batter,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: null,
      };
      battingMap.set(b.batter, batter);
    }
    batter.runs += b.runsBatter;
    if (extraType !== 'wide') batter.ballsFaced += 1;
    if (b.runsBatter === 4) batter.fours += 1;
    if (b.runsBatter === 6) batter.sixes += 1;
    if (b.isWicket) {
      batter.isOut = true;
      batter.dismissal = `${b.wicketType ?? 'out'} b ${b.bowler}`;
    }

    // Bowling stats (byes/leg-byes don't count against bowler runs)
    let bowler = bowlingMap.get(b.bowler);
    if (!bowler) {
      bowler = {
        player: b.bowler,
        legalBalls: 0,
        overs: '0.0',
        runsConceded: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
      };
      bowlingMap.set(b.bowler, bowler);
    }
    if (b.isLegal) bowler.legalBalls += 1;
    const chargedExtras = extraType === 'wide' || extraType === 'no_ball' ? b.runsExtras : 0;
    bowler.runsConceded += b.runsBatter + chargedExtras;
    if (extraType === 'wide') bowler.wides += 1;
    if (extraType === 'no_ball') bowler.noBalls += 1;
    if (b.isWicket && b.wicketType !== 'run_out') bowler.wickets += 1;

    // Over-by-over summary
    const overEntry = overMap.get(b.overNumber) ?? { runs: 0, wickets: 0 };
    overEntry.runs += b.runsTotal;
    if (b.isWicket) overEntry.wickets += 1;
    overMap.set(b.overNumber, overEntry);
  }

  const batting = [...battingMap.values()]
    .map((bat) => ({
      ...bat,
      strikeRate:
        bat.ballsFaced > 0 ? Number(((bat.runs / bat.ballsFaced) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.runs - a.runs || a.ballsFaced - b.ballsFaced);

  const bowling = [...bowlingMap.values()]
    .map((bw) => ({
      ...bw,
      overs: formatOvers(bw.legalBalls),
      economy: computeRunRate(bw.runsConceded, bw.legalBalls),
    }))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

  const oversSummary: OverSummary[] = [...overMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([over, data]) => ({
      innings: inningsNum,
      over,
      runs: data.runs,
      wickets: data.wickets,
      bucket: getPredictionBucket(data.runs),
    }));

  const board = buildScoreboard(totalRuns, totalWickets, legalBalls);

  return {
    innings: inningsNum,
    team,
    bowlingTeam,
    runs: board.runs,
    wickets: board.wickets,
    legalBalls: board.legalBalls,
    overs: board.overs,
    runRate: board.runRate,
    extras,
    batting,
    bowling,
    oversSummary,
    topScorer: batting[0] ?? null,
    topWicketTaker: bowling.find((bw) => bw.wickets > 0) ?? bowling[0] ?? null,
  };
}

export async function buildMatchFactPack(matchId: string): Promise<MatchFactPack> {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`);
  }

  const cycleBalls = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.cycle, match.currentCycle)))
    .orderBy(asc(balls.seq));

  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inningsList: InningsFactPack[] = [];
  if (inn1Balls.length > 0 || match.currentInnings === 1) {
    inningsList.push(buildInningsFactPack(1, match.teamA, match.teamB, inn1Balls));
  }
  if (inn2Balls.length > 0 || match.currentInnings === 2) {
    inningsList.push(buildInningsFactPack(2, match.teamB, match.teamA, inn2Balls));
  }

  // Overall leaders across the active cycle
  let overallTopScorer: MatchFactPack['overallTopScorer'] = null;
  let overallTopWicketTaker: MatchFactPack['overallTopWicketTaker'] = null;

  for (const inn of inningsList) {
    if (inn.topScorer) {
      if (!overallTopScorer || inn.topScorer.runs > overallTopScorer.runs) {
        overallTopScorer = { ...inn.topScorer, innings: inn.innings, team: inn.team };
      }
    }
    if (inn.topWicketTaker && inn.topWicketTaker.wickets > 0) {
      if (
        !overallTopWicketTaker ||
        inn.topWicketTaker.wickets > overallTopWicketTaker.wickets ||
        (inn.topWicketTaker.wickets === overallTopWicketTaker.wickets &&
          inn.topWicketTaker.runsConceded < overallTopWicketTaker.runsConceded)
      ) {
        overallTopWicketTaker = {
          ...inn.topWicketTaker,
          innings: inn.innings,
          team: inn.bowlingTeam,
        };
      }
    }
  }

  const lastRow = cycleBalls[cycleBalls.length - 1] ?? null;
  const allOvers = inningsList.flatMap((i) => i.oversSummary);
  const lastCompletedOver = allOvers[allOvers.length - 1] ?? null;

  const leaderboard = await getLeaderboard(matchId, match.currentCycle);

  return {
    matchId: match.id,
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    oversPerSide: match.oversPerSide,
    status: match.status,
    cycle: match.currentCycle,
    currentInnings: match.currentInnings === 2 ? 2 : 1,
    lastSeq: match.lastSeq,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    targetRuns: match.targetRuns,
    winner: match.winner,
    innings: inningsList,
    overallTopScorer,
    overallTopWicketTaker,
    lastBall: lastRow
      ? {
          seq: lastRow.seq,
          innings: lastRow.innings === 2 ? 2 : 1,
          overLabel: lastRow.overLabel,
          batter: lastRow.batter,
          bowler: lastRow.bowler,
          runsTotal: lastRow.runsTotal,
          runsBatter: lastRow.runsBatter,
          runsExtras: lastRow.runsExtras,
          extraType: lastRow.extraType,
          isWicket: lastRow.isWicket,
          wicketType: lastRow.wicketType,
        }
      : null,
    lastCompletedOver,
    leaderboardTop5: leaderboard.slice(0, 5).map((e) => ({
      rank: e.rank,
      name: e.name,
      points: e.points,
    })),
  };
}

/**
 * Layer 3 Grounding Guardrail:
 * Recursively extracts all numeric values present in the verified FACTS object.
 */
function collectAllowedNumbers(value: unknown, out: Set<number>): void {
  if (typeof value === 'number' && Number.isFinite(value)) {
    out.add(value);
    out.add(Math.floor(value));
    return;
  }
  if (typeof value === 'string') {
    const matches = value.match(/\b\d+(?:\.\d+)?\b/g);
    if (matches) {
      for (const m of matches) {
        const n = Number(m);
        if (Number.isFinite(n)) out.add(n);
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, out);
    return;
  }
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectAllowedNumbers(v, out);
  }
}

export function extractNumbers(text: string): number[] {
  const hits = text.match(/\b\d+(?:\.\d+)?\b/g);
  if (!hits) return [];
  return hits.map(Number).filter((n) => Number.isFinite(n));
}

export interface GroundingVerification {
  ok: boolean;
  ungroundedNumbers: number[];
}

/**
 * Rejects any AI response containing a number not found in `facts` or `question`.
 * Small grammatical constants (1, 2) are only allowed when also present in facts/question.
 */
export function verifyNumericGrounding(
  answer: string,
  facts: unknown,
  question = '',
): GroundingVerification {
  const allowed = new Set<number>();
  collectAllowedNumbers(facts, allowed);
  collectAllowedNumbers(question, allowed);

  const used = extractNumbers(answer);
  const ungroundedNumbers: number[] = [];

  for (const num of used) {
    if (!allowed.has(num)) {
      ungroundedNumbers.push(num);
    }
  }

  return {
    ok: ungroundedNumbers.length === 0,
    ungroundedNumbers,
  };
}
