import { env } from '../../config/env.js';

export interface LlmTextRequest {
  system: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

export interface LlmCallResult {
  text: string;
  provider: 'groq' | 'gemini' | 'openrouter';
}

// Track brief per-provider cooldowns on HTTP 429/402 so rate-limited free keys don't stall requests
const cooldownUntil = new Map<string, number>();

function isCoolingDown(provider: string): boolean {
  const until = cooldownUntil.get(provider);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldownUntil.delete(provider);
    return false;
  }
  return true;
}

function setCooldown(provider: string, status: number): void {
  if (status === 429 || status === 402 || status === 503) {
    cooldownUntil.set(provider, Date.now() + 60_000);
  }
}

async function callOpenAiCompatible(
  provider: 'groq' | 'openrouter',
  endpoint: string,
  apiKey: string,
  model: string,
  req: LlmTextRequest,
  extraHeaders?: Record<string, string>,
): Promise<LlmCallResult | null> {
  if (isCoolingDown(provider)) return null;

  const isGroqReasoning = provider === 'groq' && /gpt-oss/i.test(model);
  const maxTokens = isGroqReasoning
    ? Math.max(req.maxTokens ?? 250, 220)
    : (req.maxTokens ?? 250);

  const payload: Record<string, unknown> = {
    model,
    temperature: req.temperature ?? 0.2,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: req.system },
      { role: 'user', content: req.prompt },
    ],
  };
  if (isGroqReasoning) {
    // Prevent gpt-oss reasoning models from spending all tokens on hidden reasoning and returning empty content
    payload.reasoning_effort = 'low';
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(req.timeoutMs ?? 5000),
  });

  if (!res.ok) {
    setCooldown(provider, res.status);
    console.warn(`[ai:${provider}] HTTP ${res.status}`);
    return null;
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  return text ? { text, provider } : null;
}

async function callGemini(req: LlmTextRequest): Promise<LlmCallResult | null> {
  if (!env.GEMINI_API_KEY || isCoolingDown('gemini')) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
      generationConfig: {
        temperature: req.temperature ?? 0.2,
        maxOutputTokens: req.maxTokens ?? 250,
      },
    }),
    signal: AbortSignal.timeout(req.timeoutMs ?? 5000),
  });

  if (!res.ok) {
    setCooldown('gemini', res.status);
    console.warn(`[ai:gemini] HTTP ${res.status}`);
    return null;
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();
  return text ? { text, provider: 'gemini' } : null;
}

export function hasAnyConfiguredProvider(): boolean {
  return Boolean(env.GROQ_API_KEY || env.GEMINI_API_KEY || env.OPENROUTER_API_KEY);
}

/**
 * Free-tier fallback chain: Groq -> Gemini -> OpenRouter -> null (caller uses local fallback).
 */
export async function generateText(req: LlmTextRequest): Promise<LlmCallResult | null> {
  const attempts: Array<() => Promise<LlmCallResult | null>> = [];

  if (env.GROQ_API_KEY) {
    attempts.push(() =>
      callOpenAiCompatible(
        'groq',
        'https://api.groq.com/openai/v1/chat/completions',
        env.GROQ_API_KEY!,
        env.GROQ_MODEL,
        req,
      ),
    );
  }
  if (env.GEMINI_API_KEY) {
    attempts.push(() => callGemini(req));
  }
  if (env.OPENROUTER_API_KEY) {
    attempts.push(() =>
      callOpenAiCompatible(
        'openrouter',
        'https://openrouter.ai/api/v1/chat/completions',
        env.OPENROUTER_API_KEY!,
        env.OPENROUTER_MODEL,
        req,
        { 'HTTP-Referer': 'https://krikbuzz-live.local', 'X-Title': 'Krikbuzz Live' },
      ),
    );
  }

  for (const run of attempts) {
    try {
      const result = await run();
      if (result) return result;
    } catch (err) {
      console.warn('[ai] provider attempt failed:', err instanceof Error ? err.message : err);
    }
  }

  return null;
}

function extractJsonObject(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start !== -1 && end > start) return raw.slice(start, end + 1);
  return raw.trim();
}

export async function generateJson<T>(
  req: LlmTextRequest,
  validate: (value: unknown) => T | null,
): Promise<{ data: T; provider: LlmCallResult['provider'] } | null> {
  const res = await generateText({ ...req, temperature: req.temperature ?? 0 });
  if (!res) return null;

  try {
    const parsed = JSON.parse(extractJsonObject(res.text)) as unknown;
    const validated = validate(parsed);
    return validated !== null ? { data: validated, provider: res.provider } : null;
  } catch {
    return null;
  }
}
