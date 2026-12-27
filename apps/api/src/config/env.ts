import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

// Load local .env files without overriding host-injected environment variables (e.g. Render/Railway PORT)
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('dev-only-secret-change-in-production-32chars'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ADMIN_EMAIL: z.string().email().default('admin@krikbuzz.local'),
  ADMIN_PASSWORD: z.string().min(6).default('ChangeMe123!'),
  ADMIN_NAME: z.string().min(1).default('Match Admin'),
  DATABASE_URL: z
    .string()
    .default('postgres://krikbuzz:krikbuzz@localhost:5432/krikbuzz'),
  REDIS_URL: z.string().optional().transform((v) => (v && v.trim() !== '' ? v.trim() : undefined)),
  GROQ_API_KEY: z.string().optional().transform((v) => (v && v.trim() !== '' ? v.trim() : undefined)),
  GROQ_MODEL: z.string().default('openai/gpt-oss-20b'),
  GEMINI_API_KEY: z.string().optional().transform((v) => (v && v.trim() !== '' ? v.trim() : undefined)),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash'),
  OPENROUTER_API_KEY: z.string().optional().transform((v) => (v && v.trim() !== '' ? v.trim() : undefined)),
  OPENROUTER_MODEL: z.string().default('openrouter/free'),
  MODERATION_FAIL_CLOSED: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  SIMULATOR_ENABLED: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  VAPID_PUBLIC_KEY: z.string().optional().transform((v) => (v && v.trim() !== '' ? v.trim() : undefined)),
  VAPID_PRIVATE_KEY: z.string().optional().transform((v) => (v && v.trim() !== '' ? v.trim() : undefined)),
  VAPID_SUBJECT: z.string().default('mailto:admin@krikbuzz.local'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
