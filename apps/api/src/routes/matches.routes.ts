import { Router, type NextFunction, type Request, type Response } from 'express';
import { simulateSchema } from '@krikbuzz/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  getBallsSince,
  getMatchDetail,
  listMatches,
  recordBall,
} from '../services/match.service.js';

export const matchesRouter = Router();

// GET /api/matches
matchesRouter.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const matches = await listMatches();
    res.status(200).json({ matches });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id (UI hydration helper)
matchesRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const detail = await getMatchDetail(req.params.id);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/balls?since=<seq>
matchesRouter.get('/:id/balls', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawSince = req.query.since;
    let since = 0;

    if (rawSince !== undefined) {
      const parsed = Number(rawSince);
      if (!Number.isInteger(parsed) || parsed < 0) {
        res.status(400).json({ error: '`since` must be a non-negative integer' });
        return;
      }
      since = parsed;
    }

    const balls = await getBallsSince(req.params.id, since);
    res.status(200).json({ balls });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/simulate (admin only)
matchesRouter.post(
  '/:id/simulate',
  requireAuth,
  requireRole('admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = simulateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const result = await recordBall(req.params.id, parsed.data?.outcome);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);
