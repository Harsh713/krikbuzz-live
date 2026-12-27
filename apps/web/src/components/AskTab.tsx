'use client';

import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { AskResponse } from '@/lib/types';
import { VoiceBar } from './VoiceBar';

interface Props {
  matchId: string;
  token: string | null;
}

interface QaTurn {
  id: string;
  question: string;
  response?: AskResponse;
  error?: string;
}

const SUGGESTIONS = [
  'Top scorer?',
  'Top wicket taker?',
  'Current run rate?',
  'Extras so far?',
  'Last ball?',
  'Weather in Mumbai?',
];

export function AskTab({ matchId, token }: Props) {
  const [turns, setTurns] = useState<QaTurn[]>([]);
  const [asking, setAsking] = useState(false);

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || asking) return;

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setTurns((prev) => [...prev, { id, question: trimmed }]);
    setAsking(true);

    try {
      const response = await api.askMatch(matchId, trimmed, token);
      setTurns((prev) =>
        prev.map((t) => (t.id === id ? { ...t, response } : t)),
      );
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                error: err instanceof ApiError ? err.message : 'Unable to answer right now.',
              }
            : t,
        ),
      );
    } finally {
      setAsking(false);
    }
  }

  return (
    <section className="flex flex-col overflow-hidden rounded-[var(--kb-radius-md)] border border-[var(--kb-border)] bg-[var(--kb-surface)]">
      <div className="flex items-center justify-between border-b border-[var(--kb-border)] px-4 py-2.5">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
          Ask the match
        </h2>
        <span className="font-mono text-[10px] text-[var(--kb-text-muted)]">
          Match stats only
        </span>
      </div>

      {/* Subtle suggestion row */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--kb-border)] px-4 py-2.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={asking}
            onClick={() => void submitQuestion(s)}
            className="kb-focus rounded-full border border-[var(--kb-border)] bg-[var(--kb-bg)] px-2.5 py-1 text-[11px] text-[var(--kb-text-secondary)] transition-colors hover:border-[var(--kb-border-strong)] hover:text-[var(--kb-text)] disabled:opacity-45"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Q&A thread */}
      <div
        className="max-h-[42vh] min-h-[200px] space-y-4 overflow-y-auto px-4 py-4"
        aria-live="polite"
      >
        {turns.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--kb-text-muted)]">
            Ask anything about the live match by typing or voice.
          </p>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="kb-enter space-y-1.5">
              <p className="text-xs font-medium text-[var(--kb-text-secondary)]">
                {turn.question}
              </p>

              {turn.error ? (
                <p className="text-xs text-[var(--kb-wicket)]">{turn.error}</p>
              ) : turn.response ? (
                <div
                  className="border-l-2 pl-3"
                  style={{
                    borderColor: turn.response.refused ? 'var(--kb-extra)' : 'var(--kb-accent)',
                  }}
                >
                  <p className="text-[13.5px] leading-relaxed text-[var(--kb-text)]">
                    {turn.response.answer}
                  </p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-[var(--kb-text-muted)]">
                    {turn.response.refused ? 'Out of scope' : 'From match data'}
                    {turn.response.cached ? ' · Cached' : ''}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[var(--kb-text-muted)]">Checking match data…</p>
              )}
            </div>
          ))
        )}
      </div>

      {/* Hairline UI-inspired morphing VoiceBar */}
      <div className="border-t border-[var(--kb-border)] p-3">
        <VoiceBar onSubmit={submitQuestion} disabled={asking} />
      </div>
    </section>
  );
}
