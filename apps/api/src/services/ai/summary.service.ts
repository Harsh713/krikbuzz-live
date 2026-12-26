import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { inningsSummaries } from '../../db/schema.js';
import { assertMatchExists } from '../chat.service.js';
import { pubsub } from '../pubsub.js';
import {
  buildMatchFactPack,
  verifyNumericGrounding,
  type InningsFactPack,
} from './grounding.js';
import { generateJson, hasAnyConfiguredProvider } from './provider.js';

const summaryOutputSchema = z.object({
  summary: z.string().min(5).max(350),
  highlights: z.tuple([
    z.string().min(3).max(160),
    z.string().min(3).max(160),
    z.string().min(3).max(160),
  ]),
});

export interface InningsSummaryDto {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summary: string;
  highlights: [string, string, string];
  createdAt: string;
}

function buildDeterministicSummary(inn: InningsFactPack): {
  summary: string;
  highlights: [string, string, string];
} {
  const topBat = inn.topScorer
    ? `${inn.topScorer.player} top-scored with ${inn.topScorer.runs} off ${inn.topScorer.ballsFaced} balls`
    : `No batter recorded runs`;

  const topBowl =
    inn.topWicketTaker && inn.topWicketTaker.wickets > 0
      ? `${inn.topWicketTaker.player} took ${inn.topWicketTaker.wickets}/${inn.topWicketTaker.runsConceded} in ${inn.topWicketTaker.overs} overs`
      : `Bowling attack conceded ${inn.runs} runs at ${inn.runRate} per over`;

  const bestOver = [...inn.oversSummary].sort((a, b) => b.runs - a.runs)[0];
  const overHighlight = bestOver
    ? `Biggest over: over ${bestOver.over} yielded ${bestOver.runs} runs (${bestOver.wickets} wicket${bestOver.wickets === 1 ? '' : 's'})`
    : `Extras totaled ${inn.extras.total} (${inn.extras.wides} wides, ${inn.extras.noBalls} no-balls)`;

  return {
    summary: `${inn.team} finished innings ${inn.innings} on ${inn.runs}/${inn.wickets} in ${inn.overs} overs at a run rate of ${inn.runRate}.`,
    highlights: [topBat, topBowl, overHighlight],
  };
}

const SUMMARY_SYSTEM_PROMPT = `Summarize a completed cricket innings using ONLY the JSON FACTS.
Return ONLY JSON: {"summary": "1-2 sentences", "highlights": ["highlight 1", "highlight 2", "highlight 3"]}.
Do NOT invent any number or fact not present in FACTS.`;

export async function generateAndPublishInningsSummary(
  matchId: string,
  cycle: number,
  inningsNum: 1 | 2,
): Promise<InningsSummaryDto | null> {
  const [existing] = await db
    .select()
    .from(inningsSummaries)
    .where(
      and(
        eq(inningsSummaries.matchId, matchId),
        eq(inningsSummaries.cycle, cycle),
        eq(inningsSummaries.innings, inningsNum),
      ),
    )
    .limit(1);

  if (existing) return null; // Idempotent

  const facts = await buildMatchFactPack(matchId);
  const inn = facts.innings.find((i) => i.innings === inningsNum);
  if (!inn) return null;

  let payload = buildDeterministicSummary(inn);

  if (hasAnyConfiguredProvider()) {
    const llmRes = await generateJson(
      {
        system: SUMMARY_SYSTEM_PROMPT,
        prompt: `FACTS:\n${JSON.stringify(inn)}`,
        maxTokens: 220,
        temperature: 0.2,
        timeoutMs: 6000,
      },
      (value) => {
        const parsed = summaryOutputSchema.safeParse(value);
        return parsed.success ? parsed.data : null;
      },
    );

    if (llmRes) {
      const combined = `${llmRes.data.summary} ${llmRes.data.highlights.join(' ')}`;
      const check = verifyNumericGrounding(combined, inn);
      if (check.ok) {
        payload = llmRes.data;
      } else {
        console.warn('[summary] Rejected ungrounded LLM summary numbers:', check.ungroundedNumbers);
      }
    }
  }

  const [created] = await db
    .insert(inningsSummaries)
    .values({
      matchId,
      cycle,
      innings: inningsNum,
      summary: payload.summary,
      highlights: payload.highlights,
    })
    .onConflictDoNothing()
    .returning();

  if (!created) return null;

  await pubsub.publish(matchId, {
    type: 'innings_summary',
    matchId,
    cycle,
    innings: inningsNum,
    summary: created.summary,
    highlights: created.highlights,
  });

  return {
    id: created.id,
    matchId: created.matchId,
    cycle: created.cycle,
    innings: created.innings === 2 ? 2 : 1,
    summary: created.summary,
    highlights: created.highlights,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function getInningsSummaries(matchId: string): Promise<InningsSummaryDto[]> {
  await assertMatchExists(matchId);
  const rows = await db
    .select()
    .from(inningsSummaries)
    .where(eq(inningsSummaries.matchId, matchId))
    .orderBy(asc(inningsSummaries.cycle), asc(inningsSummaries.innings));

  return rows.map((r) => ({
    id: r.id,
    matchId: r.matchId,
    cycle: r.cycle,
    innings: r.innings === 2 ? 2 : 1,
    summary: r.summary,
    highlights: r.highlights,
    createdAt: r.createdAt.toISOString(),
  }));
}
