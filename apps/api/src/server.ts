import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDatabase } from './db/index.js';

const app = createApp();
const server = http.createServer(app);

server.listen(env.PORT, () => {
  console.log(`[krikbuzz-api] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string) {
  console.log(`[krikbuzz-api] ${signal} received, shutting down...`);
  server.close(async () => {
    await closeDatabase().catch(() => undefined);
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
