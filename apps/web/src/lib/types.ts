import type {
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  PredictionBucket,
  PublicUser,
  Scoreboard,
} from '@krikbuzz/shared';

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

export interface InningsSummaryDto {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summary: string;
  highlights: [string, string, string];
  createdAt: string;
}

export interface AskResponse {
  answer: string;
  grounded: boolean;
  refused: boolean;
  cached: boolean;
  source: 'cache' | 'llm' | 'deterministic' | 'refusal';
}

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
  extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
  batting: BatterStats[];
  bowling: BowlerStats[];
  oversSummary: OverSummary[];
}

export interface MatchScorecard {
  matchId: string;
  title: string;
  status: string;
  innings: InningsFactPack[];
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export type { BallEvent, ChatMessage, LeaderboardEntry, PredictionBucket, PublicUser, Scoreboard };
