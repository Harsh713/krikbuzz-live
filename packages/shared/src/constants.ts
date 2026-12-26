export const USER_ROLES = ['fan', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const MATCH_STATUSES = ['upcoming', 'live', 'innings_break', 'completed'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const EXTRA_TYPES = ['wide', 'no_ball', 'bye', 'leg_bye'] as const;
export type ExtraType = (typeof EXTRA_TYPES)[number];

export const WICKET_TYPES = ['bowled', 'caught', 'lbw', 'run_out', 'stumped'] as const;
export type WicketType = (typeof WICKET_TYPES)[number];

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'] as const;
export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];

export const DEMO_MATCH_ID = 'demo';

export const CHAT_RATE_LIMIT_MAX = 5;
export const CHAT_RATE_LIMIT_WINDOW_SECONDS = 10;

export const PREDICTION_POINTS_EXACT = 10;
export const PREDICTION_POINTS_ADJACENT = 3;
