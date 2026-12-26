import type { z } from 'zod';
import type {
  askSchema,
  ballEventSchema,
  chatMessageSchema,
  createChatSchema,
  createPredictionSchema,
  leaderboardEntrySchema,
  loginSchema,
  publicUserSchema,
  scoreboardSchema,
  signupSchema,
  simulateSchema,
  wsServerMessageSchema,
} from './schemas.js';

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type Scoreboard = z.infer<typeof scoreboardSchema>;
export type BallEvent = z.infer<typeof ballEventSchema>;
export type CreatePredictionInput = z.infer<typeof createPredictionSchema>;
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;
export type CreateChatInput = z.infer<typeof createChatSchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type AskInput = z.infer<typeof askSchema>;
export type SimulateInput = z.infer<typeof simulateSchema>;
export type WsServerMessage = z.infer<typeof wsServerMessageSchema>;
