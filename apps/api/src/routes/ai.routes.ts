import { Router, type NextFunction, type Request, type Response } from 'express';
import { askSchema } from '@krikbuzz/shared';
import { optionalAuth } from '../middleware/auth.js';
import { askTheMatch } from '../services/ai/ask.service.js';
import { buildMatchFactPack } from '../services/ai/grounding.js';
import { getInningsSummaries } from '../services/ai/summary.service.js';
import { checkSlidingWindowLimit } from '../services/rate-limit.js';

export const aiRouter = Router({ mergeParams: true });

// POST /api/matches/:id/ask (optional auth so automated contract tests work with or without Bearer)
aiRouter.post(
  '/ask',
  optionalAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = askSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const actorKey = req.user ? `user:${req.user.id}` : `ip:${req.ip ?? 'unknown'}`;
      const rl = await checkSlidingWindowLimit(`ask:${actorKey}`, 20, 60);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSeconds));
        res.status(429).json({
          error: 'Too many questions. Please wait a moment and try again.',
          retryAfterSeconds: rl.retryAfterSeconds,
        });
        return;
      }

      const result = await askTheMatch(req.params.id, parsed.data.question);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/matches/:id/summaries (G2 UI helper)
aiRouter.get(
  '/summaries',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const summaries = await getInningsSummaries(req.params.id);
      res.status(200).json({ summaries });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/matches/:id/scorecard (UI helper built from exact same Fact Pack!)
aiRouter.get(
  '/scorecard',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const facts = await buildMatchFactPack(req.params.id);
      res.status(200).json({ scorecard: facts });
    } catch (err) {
      next(err);
    }
  },
);
