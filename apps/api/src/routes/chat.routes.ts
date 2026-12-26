import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  CHAT_RATE_LIMIT_MAX,
  CHAT_RATE_LIMIT_WINDOW_SECONDS,
  createChatSchema,
} from '@krikbuzz/shared';
import { requireAuth } from '../middleware/auth.js';
import {
  assertMatchExists,
  getRecentChatMessages,
  postChatMessage,
} from '../services/chat.service.js';
import { checkSlidingWindowLimit } from '../services/rate-limit.js';

export const chatRouter = Router({ mergeParams: true });

// GET /api/matches/:id/chat?limit=50 (UI helper)
chatRouter.get('/chat', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawLimit = req.query.limit;
    const limit = rawLimit !== undefined ? Number(rawLimit) : 50;
    const messages = await getRecentChatMessages(
      req.params.id,
      Number.isFinite(limit) ? limit : 50,
    );
    res.status(200).json({ messages });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/chat (auth + 5 msg/10s rate limit + AI moderation -> 422)
chatRouter.post(
  '/chat',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createChatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const matchId = req.params.id;
      await assertMatchExists(matchId);

      // Rate limit BEFORE calling LLM moderation so spammers can't burn free AI quota!
      const rl = await checkSlidingWindowLimit(
        `chat:${req.user!.id}`,
        CHAT_RATE_LIMIT_MAX,
        CHAT_RATE_LIMIT_WINDOW_SECONDS,
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSeconds));
        res.status(429).json({
          error: `Rate limit exceeded: max ${CHAT_RATE_LIMIT_MAX} messages per ${CHAT_RATE_LIMIT_WINDOW_SECONDS} seconds`,
          retryAfterSeconds: rl.retryAfterSeconds,
        });
        return;
      }

      const result = await postChatMessage(
        matchId,
        { id: req.user!.id, name: req.user!.name },
        parsed.data.text,
      );

      if ('blocked' in result) {
        res.status(422).json({
          error: 'Message blocked by moderation',
          category: result.category,
          reason: result.reason,
        });
        return;
      }

      res.status(201).json({ message: result.message });
    } catch (err) {
      next(err);
    }
  },
);
