import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  role: text('role').notNull().default('fan'), // 'fan' | 'admin'
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. Matches
export const matches = pgTable('matches', {
  id: text('id').primaryKey(), // e.g. 'demo'
  title: text('title').notNull(),
  teamA: text('team_a').notNull(),
  teamB: text('team_b').notNull(),
  oversPerSide: integer('overs_per_side').notNull().default(5),
  status: text('status').notNull().default('live'), // 'upcoming' | 'live' | 'innings_break' | 'completed'
  currentCycle: integer('current_cycle').notNull().default(1),
  currentInnings: integer('current_innings').notNull().default(1), // 1 | 2
  lastSeq: integer('last_seq').notNull().default(0), // Monotonic forever — never resets on demo loop
  battingTeam: text('batting_team').notNull(),
  bowlingTeam: text('bowling_team').notNull(),
  targetRuns: integer('target_runs'),
  winner: text('winner'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 3. Balls (append-only, strictly sequenced per match)
export const balls = pgTable(
  'balls',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    cycle: integer('cycle').notNull().default(1),
    innings: integer('innings').notNull(),
    overNumber: integer('over_number').notNull(), // 1-indexed
    ballInOver: integer('ball_in_over').notNull(), // 0..6
    overLabel: text('over_label').notNull(), // e.g. '1.3'
    batter: text('batter').notNull(),
    bowler: text('bowler').notNull(),
    runsBatter: integer('runs_batter').notNull().default(0),
    runsExtras: integer('runs_extras').notNull().default(0),
    runsTotal: integer('runs_total').notNull(),
    extraType: text('extra_type'), // 'wide' | 'no_ball' | 'bye' | 'leg_bye' | null
    isLegal: boolean('is_legal').notNull(),
    isWicket: boolean('is_wicket').notNull().default(false),
    wicketType: text('wicket_type'),
    dismissedPlayer: text('dismissed_player'),
    commentary: text('commentary'),
    scoreRuns: integer('score_runs').notNull(),
    scoreWickets: integer('score_wickets').notNull(),
    scoreLegalBalls: integer('score_legal_balls').notNull(),
    scoreOvers: text('score_overs').notNull(),
    scoreRunRate: numeric('score_run_rate', { precision: 5, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_balls_match_seq').on(table.matchId, table.seq),
    index('idx_balls_cycle_innings_over').on(
      table.matchId,
      table.cycle,
      table.innings,
      table.overNumber,
    ),
  ],
);

// 4. Predictions
export const predictions = pgTable(
  'predictions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    cycle: integer('cycle').notNull().default(1),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    innings: integer('innings').notNull(),
    overNumber: integer('over_number').notNull(),
    bucket: text('bucket').notNull(), // '0-5' | '6-10' | '11+'
    actualRuns: integer('actual_runs'),
    actualBucket: text('actual_bucket'),
    points: integer('points'),
    scoredAt: timestamp('scored_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_predictions_one_per_fan_over').on(
      table.matchId,
      table.cycle,
      table.userId,
      table.innings,
      table.overNumber,
    ),
    index('idx_predictions_match_over').on(
      table.matchId,
      table.cycle,
      table.innings,
      table.overNumber,
    ),
  ],
);

// 5. Chat Messages (approved only)
export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name').notNull(),
    text: text('text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_chat_match_time').on(table.matchId, table.createdAt)],
);

// 6. Innings Summaries (G2)
export const inningsSummaries = pgTable(
  'innings_summaries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    cycle: integer('cycle').notNull().default(1),
    innings: integer('innings').notNull(),
    summary: text('summary').notNull(),
    highlights: jsonb('highlights').$type<[string, string, string]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_innings_summary_unique').on(table.matchId, table.cycle, table.innings),
  ],
);

// 7. Web Push Subscriptions (Bonus B1 — wicket notifications)
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_push_match').on(table.matchId)],
);
