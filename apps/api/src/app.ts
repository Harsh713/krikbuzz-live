import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { env } from './config/env.js';
import { aiRouter } from './routes/ai.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { chatRouter } from './routes/chat.routes.js';
import { matchesRouter } from './routes/matches.routes.js';
import { predictionsRouter } from './routes/predictions.routes.js';
import { matchPushRouter, pushConfigRouter } from './routes/push.routes.js';
import { AppError } from './services/auth.service.js';

export function createApp() {
  const app = express();

  const allowedOrigins = env.CORS_ORIGIN.split(',').map((s) => s.trim());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow curl / automated contract tests with no Origin header
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '64kb' }));

  // Friendly root landing for browser visits to the API host
  app.get('/', (_req: Request, res: Response) => {
    res.status(200).json({
      service: 'Krikbuzz Live API',
      status: 'ok',
      webClient: env.CORS_ORIGIN.split(',')[0]?.trim() || 'http://localhost:3000',
      endpoints: {
        health: '/api/health',
        matches: '/api/matches',
        demoBalls: '/api/matches/demo/balls?since=0',
        websocket: '/ws?matchId=demo&since=0',
      },
    });
  });

  // Required contract endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  // Auth routes (M1)
  app.use('/api/auth', authRouter);

  // Match & ball routes (M2)
  app.use('/api/matches', matchesRouter);

  // Predictions & leaderboard routes (M4)
  app.use('/api/matches/:id', predictionsRouter);

  // Fan chat routes (M5)
  app.use('/api/matches/:id', chatRouter);

  // AI Q&A, innings summaries, and scorecard routes (M6 + G2)
  app.use('/api/matches/:id', aiRouter);

  // Web Push notifications for wickets (Bonus B1)
  app.use('/api/push', pushConfigRouter);
  app.use('/api/matches/:id', matchPushRouter);

  // 404 handler
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Global error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[api] unhandled error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
