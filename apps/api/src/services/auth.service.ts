import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { LoginInput, PublicUser, SignupInput, UserRole } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';

const BCRYPT_ROUNDS = 10;

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
}

export function toPublicUser(row: typeof users.$inferSelect): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === 'admin' ? 'admin' : 'fan',
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(user: PublicUser): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyToken(token: string): PublicUser {
  const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
  if (!decoded || typeof decoded.sub !== 'string' || typeof decoded.email !== 'string') {
    throw new AppError(401, 'Invalid token payload');
  }
  return {
    id: decoded.sub,
    email: decoded.email,
    name: decoded.name,
    role: decoded.role === 'admin' ? 'admin' : 'fan',
  };
}

function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: string; cause?: { code?: string } };
  return record.code === '23505' || record.cause?.code === '23505';
}

export async function signup(input: SignupInput): Promise<{ token: string; user: PublicUser }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password);

  try {
    // SECURITY: Always force role='fan' on signup — never trust role from client body
    const [created] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        passwordHash,
        name: input.name.trim(),
        role: 'fan',
      })
      .returning();

    const user = toPublicUser(created);
    return { token: signToken(user), user };
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new AppError(409, 'An account with this email already exists');
    }
    throw err;
  }
}

export async function login(input: LoginInput): Promise<{ token: string; user: PublicUser }> {
  const normalizedEmail = input.email.trim().toLowerCase();

  const [found] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!found) {
    throw new AppError(401, 'Invalid email or password');
  }

  const ok = await verifyPassword(input.password, found.passwordHash);
  if (!ok) {
    throw new AppError(401, 'Invalid email or password');
  }

  const user = toPublicUser(found);
  return { token: signToken(user), user };
}
