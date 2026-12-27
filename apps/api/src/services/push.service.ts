import { eq } from 'drizzle-orm';
import * as webpush from 'web-push';
import type { BallEvent } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { db } from '../db/index.js';
import { pushSubscriptions } from '../db/schema.js';
import { assertMatchExists } from './chat.service.js';

// Persistent keys come from env; ephemeral pair keeps B1 functional even if env vars aren't set yet
const generatedKeys =
  env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? null : webpush.generateVAPIDKeys();

const vapidPublicKey = env.VAPID_PUBLIC_KEY ?? generatedKeys!.publicKey;
const vapidPrivateKey = env.VAPID_PRIVATE_KEY ?? generatedKeys!.privateKey;

webpush.setVapidDetails(env.VAPID_SUBJECT, vapidPublicKey, vapidPrivateKey);

export const usingPersistentVapidKeys = generatedKeys === null;

export function getVapidPublicKey(): string {
  return vapidPublicKey;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export async function savePushSubscription(
  matchId: string,
  input: PushSubscriptionInput,
): Promise<void> {
  await assertMatchExists(matchId);

  await db
    .insert(pushSubscriptions)
    .values({
      matchId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        matchId,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
      },
    });
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

export async function notifyWicket(ball: BallEvent): Promise<number> {
  if (!ball.isWicket) return 0;

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.matchId, ball.matchId));

  if (subs.length === 0) return 0;

  const how = ball.wicketType ? ball.wicketType.replace('_', ' ') : 'out';
  const payload = JSON.stringify({
    title: `WICKET! ${ball.batter} is out (${how})`,
    body: `${ball.bowler} strikes! Score: ${ball.scoreboard.runs}/${ball.scoreboard.wickets} (${ball.scoreboard.overs} ov)`,
    tag: `wicket-${ball.matchId}-${ball.seq}`,
    url: '/',
    seq: ball.seq,
    matchId: ball.matchId,
  });

  let sent = 0;
  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          { TTL: 60 },
        );
        sent += 1;
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        // Automatically prune expired / unsubscribed endpoints
        if (statusCode === 404 || statusCode === 410) {
          await db
            .delete(pushSubscriptions)
            .where(eq(pushSubscriptions.id, sub.id))
            .catch(() => undefined);
        }
      }
    }),
  );

  return sent;
}
