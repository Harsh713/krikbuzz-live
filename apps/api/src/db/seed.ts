import { eq } from 'drizzle-orm';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { closeDatabase, db } from './index.js';
import { matches, users } from './schema.js';
import { hashPassword } from '../services/auth.service.js';

async function seed(): Promise<void> {
  const adminEmail = env.ADMIN_EMAIL.trim().toLowerCase();
  const [existingAdmin] = await db
    .select()
    .from(users)
    .where(eq(users.email, adminEmail))
    .limit(1);

  if (!existingAdmin) {
    const passwordHash = await hashPassword(env.ADMIN_PASSWORD);
    await db.insert(users).values({
      email: adminEmail,
      passwordHash,
      name: env.ADMIN_NAME,
      role: 'admin',
    });
    console.log(`[seed] Created admin user: ${adminEmail}`);
  } else {
    console.log(`[seed] Admin user already exists: ${adminEmail}`);
  }

  const [existingMatch] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, DEMO_MATCH_ID))
    .limit(1);

  if (!existingMatch) {
    await db.insert(matches).values({
      id: DEMO_MATCH_ID,
      title: 'India vs Australia — Live Demo T5',
      teamA: 'India',
      teamB: 'Australia',
      oversPerSide: 5,
      status: 'live',
      currentCycle: 1,
      currentInnings: 1,
      lastSeq: 0,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
    });
    console.log(`[seed] Created demo match: ${DEMO_MATCH_ID}`);
  } else {
    console.log(`[seed] Demo match already exists: ${DEMO_MATCH_ID}`);
  }
}

seed()
  .then(async () => {
    await closeDatabase();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('[seed] Failed:', err);
    await closeDatabase().catch(() => undefined);
    process.exit(1);
  });
