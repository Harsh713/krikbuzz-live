import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  deletePushSubscription,
  getVapidPublicKey,
  savePushSubscription,
  usingPersistentVapidKeys,
} from '../services/push.service.js';

const subscribeSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(300),
    auth: z.string().min(6).max(120),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url().max(1000),
});

export const pushConfigRouter = Router();

// GET /api/push/vapid-public-key
pushConfigRouter.get('/vapid-public-key', (_req: Request, res: Response) => {
  res.status(200).json({
    publicKey: getVapidPublicKey(),
    persistent: usingPersistentVapidKeys,
  });
});

export const matchPushRouter = Router({ mergeParams: true });

// POST /api/matches/:id/push/subscribe
matchPushRouter.post(
  '/push/subscribe',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = subscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid push subscription',
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      await savePushSubscription(req.params.id, parsed.data);
      res.status(201).json({ subscribed: true });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/matches/:id/push/unsubscribe
matchPushRouter.post(
  '/push/unsubscribe',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = unsubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid endpoint' });
        return;
      }

      await deletePushSubscription(parsed.data.endpoint);
      res.status(200).json({ unsubscribed: true });
    } catch (err) {
      next(err);
    }
  },
);
