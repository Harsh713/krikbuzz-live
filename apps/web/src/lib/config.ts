export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
).replace(/\/+$/, '');

export const WS_URL = (
  process.env.NEXT_PUBLIC_WS_URL ??
  API_URL.replace(/^http/i, 'ws')
).replace(/\/+$/, '');

export const DEFAULT_MATCH_ID = 'demo';
