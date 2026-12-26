import { asc, desc, eq } from 'drizzle-orm';
import type { ChatMessage } from '@krikbuzz/shared';
import { db } from '../db/index.js';
import { chatMessages, matches } from '../db/schema.js';
import { AppError } from './auth.service.js';
import { moderateChatMessage } from './moderation.service.js';
import { pubsub } from './pubsub.js';

function toChatMessageDto(row: typeof chatMessages.$inferSelect): ChatMessage {
  return {
    id: row.id,
    matchId: row.matchId,
    userId: row.userId,
    userName: row.userName,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function assertMatchExists(matchId: string): Promise<void> {
  const [match] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`);
  }
}

export async function postChatMessage(
  matchId: string,
  user: { id: string; name: string },
  text: string,
): Promise<{ message: ChatMessage } | { blocked: true; category: string; reason: string }> {
  const decision = await moderateChatMessage(text);
  if (!decision.allowed) {
    // Do NOT persist or broadcast blocked messages
    return {
      blocked: true,
      category: decision.category,
      reason: decision.reason,
    };
  }

  const [created] = await db
    .insert(chatMessages)
    .values({
      matchId,
      userId: user.id,
      userName: user.name,
      text,
    })
    .returning();

  const message = toChatMessageDto(created);

  await pubsub.publish(matchId, {
    type: 'chat',
    matchId,
    message,
  });

  return { message };
}

export async function getRecentChatMessages(
  matchId: string,
  limit = 50,
): Promise<ChatMessage[]> {
  await assertMatchExists(matchId);
  const safeLimit = Math.max(1, Math.min(200, limit));

  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.matchId, matchId))
    .orderBy(desc(chatMessages.createdAt))
    .limit(safeLimit);

  return rows.reverse().map(toChatMessageDto);
}

export { asc };
