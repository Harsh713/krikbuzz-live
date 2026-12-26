import { and, eq } from 'drizzle-orm';
import type { BallEvent } from '@krikbuzz/shared';
import { db } from '../../db/index.js';
import { balls } from '../../db/schema.js';
import { pubsub } from '../pubsub.js';
import { generateText, hasAnyConfiguredProvider } from './provider.js';

function pickTemplate(templates: string[], seed: number): string {
  return templates[Math.abs(seed) % templates.length];
}

/**
 * Strictly grounded deterministic fallback commentary (0 LLM calls, always available).
 */
export function buildTemplateCommentary(ball: BallEvent): string {
  const score = `${ball.scoreboard.runs}/${ball.scoreboard.wickets} (${ball.scoreboard.overs})`;

  if (ball.isWicket) {
    const how = ball.wicketType ? ball.wicketType.replace('_', ' ') : 'out';
    return pickTemplate(
      [
        `WICKET! ${ball.batter} is ${how} off ${ball.bowler}! Score: ${score}.`,
        `Big breakthrough! ${ball.bowler} dismisses ${ball.batter} (${how}). ${score}.`,
        `Gone! ${ball.batter} departs (${how}) against ${ball.bowler}. Now ${score}.`,
      ],
      ball.seq,
    );
  }

  if (ball.extraType === 'wide') {
    return pickTemplate(
      [
        `Wide ball from ${ball.bowler} — ${ball.runsExtras} extra added. ${score}.`,
        `Strays outside the line! ${ball.bowler} concedes a wide (${ball.runsExtras} extra). ${score}.`,
      ],
      ball.seq,
    );
  }

  if (ball.extraType === 'no_ball') {
    const batNote = ball.runsBatter > 0 ? ` plus ${ball.runsBatter} off the bat` : '';
    return `No-ball by ${ball.bowler}! ${ball.runsExtras} extra${batNote}. ${score}.`;
  }

  if (ball.extraType === 'bye' || ball.extraType === 'leg_bye') {
    const label = ball.extraType === 'bye' ? 'Bye' : 'Leg-bye';
    return `${label}: ${ball.runsExtras} extra off ${ball.bowler}. Score moves to ${score}.`;
  }

  if (ball.runsBatter === 6) {
    return pickTemplate(
      [
        `SIX! ${ball.batter} launches ${ball.bowler} for a maximum! ${score}.`,
        `Huge hit! ${ball.batter} clears the ropes for 6 off ${ball.bowler}. ${score}.`,
      ],
      ball.seq,
    );
  }

  if (ball.runsBatter === 4) {
    return pickTemplate(
      [
        `FOUR! ${ball.batter} dispatches ${ball.bowler} to the boundary! ${score}.`,
        `Crisp timing from ${ball.batter} for 4 runs off ${ball.bowler}. ${score}.`,
      ],
      ball.seq,
    );
  }

  if (ball.runsBatter === 0) {
    return pickTemplate(
      [
        `Dot ball! Tight line from ${ball.bowler} to ${ball.batter}. ${score}.`,
        `No run — ${ball.bowler} keeps ${ball.batter} quiet. ${score}.`,
      ],
      ball.seq,
    );
  }

  const runWord = ball.runsBatter === 1 ? 'run' : 'runs';
  return `${ball.batter} takes ${ball.runsBatter} ${runWord} off ${ball.bowler}. ${score}.`;
}

const COMMENTARY_SYSTEM_PROMPT = `You write live cricket ball-by-ball commentary.
Write EXACTLY ONE short line (max 22 words) describing ONLY the facts in the JSON.
Do NOT invent fielding positions, shot speeds, stadium details, weather, history, or any number not in the JSON.`;

/**
 * Generates one line of grounded commentary asynchronously.
 * NEVER blocks the live ball feed. Conserves free-tier LLM quota by gating on viewer count
 * and prioritizing high-impact balls (wickets, 4s, 6s, no-balls, end-of-over).
 */
export async function generateAndPublishCommentary(
  ball: BallEvent,
  viewerCount: number,
): Promise<void> {
  const isHighImpact =
    ball.isWicket ||
    ball.runsBatter >= 4 ||
    ball.extraType === 'no_ball' ||
    ball.ballInOver === 6;

  let commentary: string | null = null;

  const shouldCallLlm =
    viewerCount > 0 && hasAnyConfiguredProvider() && (isHighImpact || ball.seq % 4 === 0);

  if (shouldCallLlm) {
    const factPayload = {
      overLabel: ball.overLabel,
      batter: ball.batter,
      bowler: ball.bowler,
      runsBatter: ball.runsBatter,
      runsExtras: ball.runsExtras,
      runsTotal: ball.runsTotal,
      extraType: ball.extraType,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      scoreRuns: ball.scoreboard.runs,
      scoreWickets: ball.scoreboard.wickets,
      scoreOvers: ball.scoreboard.overs,
      scoreRunRate: ball.scoreboard.runRate,
    };

    const llmRes = await generateText({
      system: COMMENTARY_SYSTEM_PROMPT,
      prompt: `Ball JSON: ${JSON.stringify(factPayload)}`,
      maxTokens: 60,
      temperature: 0.4,
      timeoutMs: 4500,
    });

    if (llmRes?.text) {
      const cleaned = llmRes.text.replace(/[\r\n]+/g, ' ').replace(/^["']|["']$/g, '').trim();
      if (cleaned.length > 0) {
        commentary = cleaned.length > 180 ? `${cleaned.slice(0, 177)}...` : cleaned;
      }
    }
  }

  if (!commentary) {
    commentary = buildTemplateCommentary(ball);
  }

  // Persist to Postgres (never fail loudly if row disappeared)
  await db
    .update(balls)
    .set({ commentary })
    .where(and(eq(balls.matchId, ball.matchId), eq(balls.seq, ball.seq)));

  await pubsub.publish(ball.matchId, {
    type: 'commentary',
    matchId: ball.matchId,
    seq: ball.seq,
    commentary,
  });
}
