'use client';

import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { BallEvent, InningsSummaryDto, MatchSummary, PublicUser } from '@/lib/types';
import { getBallBadgeStyle } from './ScoreboardHeader';

interface Props {
  match: MatchSummary | null;
  balls: BallEvent[];
  summaries: InningsSummaryDto[];
  user: PublicUser | null;
  token: string | null;
}

const ADMIN_OUTCOMES = ['0', '1', '4', '6', 'wicket', 'wide', 'no_ball'] as const;

export function LiveFeedTab({ match, balls, summaries, user, token }: Props) {
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  const reversedBalls = [...balls].reverse();
  const activeSummaries = match
    ? summaries.filter((s) => s.cycle === match.currentCycle)
    : [];

  async function triggerSim(outcome?: string) {
    if (!match || !token) return;
    setSimError(null);
    setSimulating(true);
    try {
      await api.simulateBall(match.id, token, outcome);
    } catch (err) {
      setSimError(err instanceof ApiError ? err.message : 'Simulation failed');
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Admin simulate bar — flat hairline style */}
      {user?.role === 'admin' && token && (
        <section className="rounded-[var(--kb-radius-md)] border border-[var(--kb-border-strong)] bg-[var(--kb-surface)] p-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-extra)]">
              Admin · Simulate delivery
            </h2>
            <button
              type="button"
              disabled={simulating}
              onClick={() => void triggerSim()}
              className="kb-focus rounded-[var(--kb-radius-sm)] bg-[var(--kb-text)] px-2.5 py-1 text-[11px] font-medium text-[var(--kb-bg)] hover:opacity-90 disabled:opacity-45"
            >
              Random
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {ADMIN_OUTCOMES.map((o) => (
              <button
                key={o}
                type="button"
                disabled={simulating}
                onClick={() => void triggerSim(o)}
                className="kb-focus rounded-[var(--kb-radius-sm)] border border-[var(--kb-border)] bg-[var(--kb-bg)] px-2.5 py-1 font-mono text-[11px] text-[var(--kb-text-secondary)] transition-colors hover:border-[var(--kb-border-strong)] hover:text-[var(--kb-text)] disabled:opacity-45"
              >
                {o.replace('_', ' ')}
              </button>
            ))}
          </div>
          {simError && <p className="mt-2 text-xs text-[var(--kb-wicket)]">{simError}</p>}
        </section>
      )}

      {/* G2 Innings Summary — editorial callout */}
      {activeSummaries.map((s) => (
        <article
          key={s.id}
          className="kb-enter rounded-[var(--kb-radius-md)] border border-[var(--kb-border-strong)] bg-[var(--kb-surface)] p-4"
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-accent)]">
            Innings {s.innings} Summary
          </p>
          <p className="mt-1.5 text-sm font-medium leading-relaxed text-[var(--kb-text)]">
            {s.summary}
          </p>
          <ol className="mt-3 space-y-1.5 border-t border-[var(--kb-border)] pt-3 text-xs text-[var(--kb-text-secondary)]">
            {s.highlights.map((h, i) => (
              <li key={i} className="flex items-baseline gap-2.5">
                <span className="font-mono text-[10px] text-[var(--kb-text-muted)] tabular-nums">
                  0{i + 1}
                </span>
                <span>{h}</span>
              </li>
            ))}
          </ol>
        </article>
      ))}

      {/* Flat hairline ball-by-ball feed */}
      {reversedBalls.length === 0 ? (
        <div className="rounded-[var(--kb-radius-md)] border border-dashed border-[var(--kb-border-strong)] px-6 py-12 text-center">
          <p className="text-sm font-medium text-[var(--kb-text-secondary)]">
            Waiting for the next delivery
          </p>
          <p className="mt-1 text-xs text-[var(--kb-text-muted)]">
            Ball-by-ball updates stream live every few seconds.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[var(--kb-radius-md)] border border-[var(--kb-border)] bg-[var(--kb-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--kb-border)] px-4 py-2.5">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
              Commentary
            </h2>
            <span className="font-mono text-[10px] text-[var(--kb-text-muted)] tabular-nums">
              {reversedBalls.length} balls
            </span>
          </div>

          <ul className="divide-y divide-[var(--kb-border)]" aria-label="Ball-by-ball feed">
            {reversedBalls.map((ball) => {
              const badge = getBallBadgeStyle(ball);
              return (
                <li
                  key={ball.seq}
                  className="kb-enter px-4 py-3.5 transition-colors hover:bg-[var(--kb-surface-hover)]/60"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="flex w-10 shrink-0 flex-col items-center gap-1 pt-0.5">
                      <span
                        style={badge.style}
                        className="inline-flex h-7 min-w-[2rem] items-center justify-center rounded-[var(--kb-radius-sm)] border px-1.5 font-mono text-xs font-semibold tabular-nums"
                      >
                        {badge.label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--kb-text-muted)] tabular-nums">
                        {ball.overLabel}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-xs font-medium text-[var(--kb-text-secondary)]">
                          {ball.bowler} to{' '}
                          <span className="text-[var(--kb-text)]">{ball.batter}</span>
                        </p>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--kb-text-muted)] tabular-nums">
                          {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                        </span>
                      </div>

                      {ball.commentary ? (
                        <p className="mt-1 text-[13.5px] leading-snug text-[var(--kb-text)]">
                          {ball.commentary}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-[var(--kb-text-muted)]">
                          Writing line…
                        </p>
                      )}

                      {ball.extraType && (
                        <span className="mt-1.5 inline-block font-mono text-[10px] uppercase tracking-wider text-[var(--kb-extra)]">
                          {ball.extraType.replace('_', ' ')}
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
