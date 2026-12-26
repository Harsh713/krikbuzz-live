import { z } from 'zod';
import { env } from '../config/env.js';
import { generateJson, hasAnyConfiguredProvider } from './ai/provider.js';

export interface ModerationDecision {
  allowed: boolean;
  category: 'none' | 'abuse' | 'harassment' | 'hate' | 'spam' | 'threat';
  reason: string;
  stage: 'deterministic' | 'llm' | 'fallback';
}

const llmModerationSchema = z.object({
  allowed: z.boolean(),
  category: z.enum(['none', 'abuse', 'harassment', 'hate', 'spam', 'threat']).default('none'),
  reason: z.string().default(''),
});

// Stage 1: zero-cost deterministic patterns for blatant abuse, threats, and spam
const BLOCKED_PATTERNS: Array<{
  pattern: RegExp;
  category: ModerationDecision['category'];
  reason: string;
}> = [
  {
    pattern: /\b(kill yourself|kys|go die|hope you die|i will kill you|i'?m going to kill)\b/i,
    category: 'threat',
    reason: 'Threats or self-harm encouragement are not allowed.',
  },
  {
    pattern: /\b(bhenchod|madarchod|chutiya|gandu|harami|randi|bsdk|mc\b|bc\b)\b/i,
    category: 'abuse',
    reason: 'Abusive language is not allowed in fan chat.',
  },
  {
    pattern: /\b(motherfucker|fuck\s+you|fucker|asshole|bitch|bastard|dickhead|slut|whore|retard|nigger|faggot|cunt)\b/i,
    category: 'abuse',
    reason: 'Abusive or hateful language is not allowed in fan chat.',
  },
  {
    pattern: /\b(you are an? (idiot|moron|loser|scum)|shut up idiot|dumb idiot)\b/i,
    category: 'harassment',
    reason: 'Personal harassment is not allowed in fan chat.',
  },
  {
    pattern: /(free\s+(crypto|money|iphone|bitcoin)|click\s+here\s+now|t\.me\/|telegram\.me\/|bit\.ly\/|tinyurl\.com\/)/i,
    category: 'spam',
    reason: 'Spam or suspicious promotional links are not allowed.',
  },
];

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/(.)\1{2,}/g, '$1$1');
}

export function runDeterministicModeration(text: string): ModerationDecision | null {
  const normalized = normalizeForMatch(text);
  for (const rule of BLOCKED_PATTERNS) {
    if (rule.pattern.test(text) || rule.pattern.test(normalized)) {
      return {
        allowed: false,
        category: rule.category,
        reason: rule.reason,
        stage: 'deterministic',
      };
    }
  }
  return null;
}

const MODERATION_SYSTEM_PROMPT = `You are a live cricket fan chat moderator.
Return ONLY valid JSON: {"allowed": boolean, "category": "none|abuse|harassment|hate|spam|threat", "reason": "short reason"}.

ALLOW normal enthusiastic cricket banter and criticism of play, such as:
- "What a massive six!" / "Smash him!" / "Crush them!" / "Destroyed that bowling!"
- "Out! Bowled him!" / "Terrible shot" / "What a choke" / "No chance India loses this"

BLOCK real harm:
- Hate speech, slurs, profanity aimed at people/teams
- Personal harassment, bullying, or insults
- Threats of violence or self-harm
- Spam, scams, phishing links`;

export async function moderateChatMessage(text: string): Promise<ModerationDecision> {
  // Stage 1: <1ms, 0 LLM calls
  const blocked = runDeterministicModeration(text);
  if (blocked) return blocked;

  // Stage 2: LLM classifier (only when a free provider key is configured)
  if (hasAnyConfiguredProvider()) {
    const llmResult = await generateJson(
      {
        system: MODERATION_SYSTEM_PROMPT,
        prompt: `Message: ${JSON.stringify(text)}`,
        maxTokens: 120,
        temperature: 0,
        timeoutMs: 3000,
      },
      (value) => {
        const parsed = llmModerationSchema.safeParse(value);
        return parsed.success ? parsed.data : null;
      },
    );

    if (llmResult) {
      return {
        allowed: llmResult.data.allowed,
        category: llmResult.data.allowed ? 'none' : llmResult.data.category,
        reason: llmResult.data.reason || (llmResult.data.allowed ? '' : 'Flagged by moderation.'),
        stage: 'llm',
      };
    }

    if (env.MODERATION_FAIL_CLOSED) {
      return {
        allowed: false,
        category: 'abuse',
        reason: 'Moderation service temporarily unavailable. Please try again.',
        stage: 'fallback',
      };
    }
  }

  return {
    allowed: true,
    category: 'none',
    reason: '',
    stage: 'fallback',
  };
}
