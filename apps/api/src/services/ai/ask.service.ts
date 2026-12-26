import {
  buildMatchFactPack,
  verifyNumericGrounding,
  type MatchFactPack,
} from './grounding.js';
import { generateText, hasAnyConfiguredProvider } from './provider.js';

export interface AskAnswer {
  answer: string;
  grounded: boolean;
  refused: boolean;
  cached: boolean;
  source: 'cache' | 'llm' | 'deterministic' | 'refusal';
}

const askCache = new Map<string, { answer: AskAnswer; expiresAt: number }>();

const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /\b(weather|rain|temperature|humidity|forecast)\b/i,
  /\b(pitch report|dew factor|stadium capacity|crowd size|ticket price)\b/i,
  /\b(who will win|predict.*winner|chances of winning|win probability|odds)\b/i,
  /\b(centur(?:y|ies)|hundreds|fifties|half[- ]centur(?:y|ies)|all[- ]time|international|t20i|career|world cup|ipl|test match|odi|net worth|age|birthday|wife|salary|height|biography|history|total matches|matches played)\b/i,
  /\b(pm|president|stock|bitcoin|recipe|movie|capital of|prime minister)\b/i,
];

function isClearlyOutOfScope(question: string): boolean {
  return OUT_OF_SCOPE_PATTERNS.some((p) => p.test(question));
}

function buildRefusal(): AskAnswer {
  return {
    answer:
      "I can't answer that from this match's stored ball-by-ball data. Try asking about the score, run rate, top scorer, top wicket-taker, extras, last over, last ball, or leaderboard.",
    grounded: false,
    refused: true,
    cached: false,
    source: 'refusal',
  };
}

/**
 * Deterministic fact-only answering (used when no LLM key is set OR as safe fallback if verifier rejects LLM output).
 */
export function answerFromFactsDeterministically(
  question: string,
  facts: MatchFactPack,
): AskAnswer | null {
  const q = question.toLowerCase();
  const currentInnings =
    facts.innings.find((i) => i.innings === facts.currentInnings) ?? facts.innings[0];

  if (!currentInnings || (currentInnings.runs === 0 && currentInnings.legalBalls === 0 && !facts.lastBall)) {
    return {
      answer: 'No deliveries have been bowled yet in this match cycle.',
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Top scorer
  if (/(top|highest|leading|most).*(scorer|runs|batsman|batter)/.test(q) || /who.*(top scorer|scored.*most)/.test(q)) {
    const top = facts.overallTopScorer;
    if (!top) return buildRefusal();
    const fourWord = top.fours === 1 ? 'four' : 'fours';
    const sixWord = top.sixes === 1 ? 'six' : 'sixes';
    return {
      answer: `${top.player} (${top.team}) is the top scorer with ${top.runs} runs off ${top.ballsFaced} balls (SR ${top.strikeRate}, ${top.fours} ${fourWord}, ${top.sixes} ${sixWord}).`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Top wicket-taker / best bowler
  if (/(top|most|leading|best).*(wicket|bowler)/.test(q) || /who.*took.*most/.test(q)) {
    const topB = facts.overallTopWicketTaker;
    if (!topB) {
      return {
        answer: 'No wickets have fallen yet in the current match cycle.',
        grounded: true,
        refused: false,
        cached: false,
        source: 'deterministic',
      };
    }
    return {
      answer: `${topB.player} (${topB.team}) leads the bowling with ${topB.wickets} wicket${topB.wickets === 1 ? '' : 's'} for ${topB.runsConceded} runs in ${topB.overs} overs (economy ${topB.economy}).`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Extras
  if (/\b(extra|extras|wide|wides|no[- ]?ball|bye|leg[- ]?bye)\b/.test(q)) {
    const ex = currentInnings.extras;
    return {
      answer: `${currentInnings.team} have received ${ex.total} extras in innings ${currentInnings.innings}: ${ex.wides} wides, ${ex.noBalls} no-balls, ${ex.byes} byes, and ${ex.legByes} leg-byes.`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Last ball
  if (/\b(last ball|previous ball|latest ball|recent ball)\b/.test(q) && facts.lastBall) {
    const lb = facts.lastBall;
    const eventDesc = lb.isWicket
      ? `a wicket (${lb.wicketType ?? 'out'})`
      : lb.extraType
        ? `${lb.extraType.replace('_', ' ')} (${lb.runsTotal} runs total)`
        : `${lb.runsTotal} runs`;
    return {
      answer: `On the last ball (${lb.overLabel}, innings ${lb.innings}), ${lb.bowler} bowled to ${lb.batter}: ${eventDesc}.`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Last over / specific over
  const overMatch = q.match(/\bover\s+(\d+)\b/);
  if (overMatch) {
    const reqOver = Number(overMatch[1]);
    const hit = currentInnings.oversSummary.find((o) => o.over === reqOver);
    if (!hit) {
      return {
        answer: `Over ${reqOver} has not been bowled yet in innings ${currentInnings.innings}.`,
        grounded: true,
        refused: false,
        cached: false,
        source: 'deterministic',
      };
    }
    return {
      answer: `Innings ${hit.innings}, over ${hit.over}: ${hit.runs} runs and ${hit.wickets} wicket${hit.wickets === 1 ? '' : 's'} (bucket ${hit.bucket}).`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  if (/\b(last over|previous over|latest over)\b/.test(q) && facts.lastCompletedOver) {
    const lo = facts.lastCompletedOver;
    return {
      answer: `The latest over (innings ${lo.innings}, over ${lo.over}) produced ${lo.runs} runs and ${lo.wickets} wicket${lo.wickets === 1 ? '' : 's'} (bucket ${lo.bucket}).`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Run rate
  if (/\brun rate\b|\brpo\b|\bscoring rate\b/.test(q)) {
    return {
      answer: `${currentInnings.team}'s current run rate is ${currentInnings.runRate} (${currentInnings.runs}/${currentInnings.wickets} in ${currentInnings.overs} overs).`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Target / winner
  if (/\b(target|need to win|chase)\b/.test(q)) {
    if (facts.targetRuns === null) {
      return {
        answer: 'No target has been set yet — innings 1 is still in progress.',
        grounded: true,
        refused: false,
        cached: false,
        source: 'deterministic',
      };
    }
    const needed = Math.max(0, facts.targetRuns - currentInnings.runs);
    return {
      answer: `The target is ${facts.targetRuns}. ${currentInnings.team} are ${currentInnings.runs}/${currentInnings.wickets} (${currentInnings.overs} overs) and need ${needed} more run${needed === 1 ? '' : 's'}.`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  if (/\b(winner|who won|result)\b/.test(q)) {
    if (!facts.winner) {
      return {
        answer: `The match is still ${facts.status.replace('_', ' ')} — no winner yet.`,
        grounded: true,
        refused: false,
        cached: false,
        source: 'deterministic',
      };
    }
    return {
      answer: facts.winner === 'Tie' ? 'The match ended in a tie.' : `${facts.winner} won the match.`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Leaderboard
  if (/\b(leaderboard|leading predictions|top fan|prediction points)\b/.test(q)) {
    if (facts.leaderboardTop5.length === 0) {
      return {
        answer: 'No predictions have been scored yet on the leaderboard.',
        grounded: true,
        refused: false,
        cached: false,
        source: 'deterministic',
      };
    }
    const leader = facts.leaderboardTop5[0];
    return {
      answer: `${leader.name} leads the prediction leaderboard with ${leader.points} points.`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  // Score / overs (never match generic "how many ..." questions unrelated to this match!)
  if (
    /\b(current score|what is the score|team score|score now|score|overs bowled)\b/.test(q) ||
    /\bhow many (runs|wickets|overs|balls|fours|sixes)\b/.test(q)
  ) {
    return {
      answer: `${currentInnings.team} are ${currentInnings.runs}/${currentInnings.wickets} in ${currentInnings.overs} overs (run rate ${currentInnings.runRate}) in innings ${currentInnings.innings}.`,
      grounded: true,
      refused: false,
      cached: false,
      source: 'deterministic',
    };
  }

  return null;
}

const ASK_SYSTEM_PROMPT = `You are "Ask the Match" for Krikbuzz Live.
Answer the user's question ONLY using the JSON FACTS provided.
STRICT RULES:
1. NEVER invent, estimate, or recall any number, player bio, weather, pitch report, or external cricket stat.
2. Do NOT perform new arithmetic outside FACTS.
3. If FACTS cannot answer the question completely, reply starting with exactly: REFUSE: followed by a short explanation.
4. Keep grounded answers crisp (1-2 sentences).`;

export async function askTheMatch(matchId: string, question: string): Promise<AskAnswer> {
  // Layer 0: fast out-of-scope refusal (0 LLM calls)
  if (isClearlyOutOfScope(question)) {
    return buildRefusal();
  }

  const facts = await buildMatchFactPack(matchId);
  const cacheKey = `${matchId}:${facts.lastSeq}:${question.trim().toLowerCase()}`;
  const cached = askCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.answer, cached: true, source: 'cache' };
  }

  let result: AskAnswer | null = null;

  // Layer 2 + 3: LLM answer verified strictly against FACTS numbers
  if (hasAnyConfiguredProvider()) {
    const llmRes = await generateText({
      system: ASK_SYSTEM_PROMPT,
      prompt: `FACTS:\n${JSON.stringify(facts)}\n\nQUESTION: ${question}`,
      maxTokens: 160,
      temperature: 0,
      timeoutMs: 5000,
    });

    if (llmRes?.text) {
      const raw = llmRes.text.trim();
      if (/^REFUSE:/i.test(raw)) {
        result = buildRefusal();
      } else {
        const verification = verifyNumericGrounding(raw, facts, question);
        if (verification.ok) {
          result = {
            answer: raw,
            grounded: true,
            refused: false,
            cached: false,
            source: 'llm',
          };
        } else {
          console.warn(
            '[ask] Blocked ungrounded LLM numbers:',
            verification.ungroundedNumbers,
          );
          // Safe fallback: deterministic answer if we recognize the intent, else refusal
          result = answerFromFactsDeterministically(question, facts) ?? buildRefusal();
        }
      }
    }
  }

  // Zero-key / fallback deterministic path
  if (!result) {
    result = answerFromFactsDeterministically(question, facts) ?? buildRefusal();
  }

  // Cache for 60s keyed by lastSeq (automatically invalidates on next ball!)
  askCache.set(cacheKey, { answer: result, expiresAt: Date.now() + 60_000 });
  if (askCache.size > 2000) {
    const now = Date.now();
    for (const [k, v] of askCache.entries()) {
      if (v.expiresAt <= now) askCache.delete(k);
    }
  }

  return result;
}
