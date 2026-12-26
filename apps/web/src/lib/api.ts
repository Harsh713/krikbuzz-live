import { API_URL } from './config';
import type {
  AskResponse,
  AuthResponse,
  BallEvent,
  ChatMessage,
  InningsSummaryDto,
  LeaderboardEntry,
  MatchScorecard,
  MatchSummary,
  PredictionBucket,
  PredictionDto,
  PublicUser,
} from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly retryAfterSeconds?: number,
    public readonly category?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const retryAfterHeader = res.headers.get('retry-after');
    const retryAfter =
      retryAfterHeader !== null
        ? Number(retryAfterHeader)
        : typeof data.retryAfterSeconds === 'number'
          ? data.retryAfterSeconds
          : undefined;

    const message =
      typeof data.reason === 'string' && data.reason.length > 0
        ? data.reason
        : typeof data.error === 'string'
          ? data.error
          : `Request failed (${res.status})`;

    throw new ApiError(
      res.status,
      message,
      retryAfter,
      typeof data.category === 'string' ? data.category : undefined,
    );
  }

  return data as T;
}

export const api = {
  signup: (email: string, password: string, name: string) =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: (token: string) => request<{ user: PublicUser }>('/api/auth/me', {}, token),

  getMatchDetail: (matchId: string) =>
    request<{ match: MatchSummary; recentBalls: BallEvent[] }>(`/api/matches/${matchId}`),

  getBallsSince: (matchId: string, since: number) =>
    request<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?since=${since}`),

  getLeaderboard: (matchId: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`),

  getMyPredictions: (matchId: string, token: string) =>
    request<{ predictions: PredictionDto[] }>(`/api/matches/${matchId}/predictions/me`, {}, token),

  createPrediction: (
    matchId: string,
    token: string,
    body: { innings: 1 | 2; over: number; bucket: PredictionBucket },
  ) =>
    request<{ prediction: PredictionDto }>(
      `/api/matches/${matchId}/predictions`,
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),

  getChat: (matchId: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat?limit=60`),

  postChat: (matchId: string, token: string, text: string) =>
    request<{ message: ChatMessage }>(
      `/api/matches/${matchId}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token,
    ),

  askMatch: (matchId: string, question: string, token?: string | null) =>
    request<AskResponse>(
      `/api/matches/${matchId}/ask`,
      { method: 'POST', body: JSON.stringify({ question }) },
      token,
    ),

  getScorecard: (matchId: string) =>
    request<{ scorecard: MatchScorecard }>(`/api/matches/${matchId}/scorecard`),

  getSummaries: (matchId: string) =>
    request<{ summaries: InningsSummaryDto[] }>(`/api/matches/${matchId}/summaries`),

  simulateBall: (matchId: string, token: string, outcome?: string) =>
    request<{ ball: BallEvent }>(
      `/api/matches/${matchId}/simulate`,
      { method: 'POST', body: JSON.stringify(outcome ? { outcome } : {}) },
      token,
    ),
};
