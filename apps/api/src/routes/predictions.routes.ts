import { Router, type NextFunction, type Request, type Response } from 'express';
import { createPredictionSchema } from '@krikbuzz/shared';
import { requireAuth } from '../middleware/auth.js';
import {
  createPrediction,
  getLeaderboard,
  getUserPredictions,
} from '../services/predictions.service.js';

export const predictionsRouter = Router({ mergeParams: true });

// POST /api/matches/:id/predictions
predictionsRouter.post(
  '/predictions',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createPredictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const prediction = await createPrediction(
        req.params.id,
        req.user!.id,
        parsed.data,
      );
      res.status(201).json({ prediction });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/matches/:id/predictions/me (UI helper)
predictionsRouter.get(
  '/predictions/me',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const predictions = await getUserPredictions(req.params.id, req.user!.id);
      res.status(200).json({ predictions });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/matches/:id/leaderboard
predictionsRouter.get(
  '/leaderboard',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const leaderboard = await getLeaderboard(req.params.id);
      res.status(200).json({ leaderboard });
    } catch (err) {
      next(err);
    }
  },
);
