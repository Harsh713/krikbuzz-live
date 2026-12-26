import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDatabase } from './db/index.js';
import { closeRateLimiter } from './services/rate-limit.js';
import { startDemoSimulator, stopDemoSimulator } from './services/simulator.service.js';
import { attachWebSocketHub, closeWebSocketHub } from './services/ws-hub.js';

const app = createApp();
const server = http.createServer(app);
attachWebSocketHub(server);

server.listen(env.PORT, () => {
  console.log(`[krikbuzz-api] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  if (env.SIMULATOR_ENABLED) {
    void startDemoSimulator();
  }
});

async function shutdown(signal: string) {
  console.log(`[krikbuzz-api] ${signal} received, shutting down...`);
  stopDemoSimulator();
  await closeRateLimiter().catch(() => undefined);
  await closeWebSocketHub().catch(() => undefined);
  server.close(async () => {
    await closeDatabase().catch(() => undefined);
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
