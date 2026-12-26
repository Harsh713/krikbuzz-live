'use client';

import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { BallEvent, InningsSummaryDto, MatchSummary, PublicUser } from '@/lib/types';
import { formatBallBadge } from './ScoreboardHeader';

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
    <div className="space-y-4">
      {/* Admin Quick Controls */}
      {user?.role === 'admin' && token && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Admin Controls · Simulate Ball
            </h2>
            <button
              type="button"
              disabled={simulating}
              onClick={() => void triggerSim()}
              className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              Random
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ADMIN_OUTCOMES.map((o) => (
              <button
                key={o}
                type="button"
                disabled={simulating}
                onClick={() => void triggerSim(o)}
                className="rounded-lg border border-amber-500/30 bg-slate-900 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
              >
                {o.replace('_', ' ')}
              </button>
            ))}
          </div>
          {simError && <p className="mt-2 text-xs text-rose-300">{simError}</p>}
        </section>
      )}

      {/* G2 Innings Summary Cards */}
      {activeSummaries.map((s) => (
        <article
          key={s.id}
          className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/50 to-slate-900/90 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              Innings {s.innings} Summary · AI Grounded
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-white">{s.summary}</p>
          <ul className="mt-2.5 space-y-1.5 text-xs text-slate-300">
            {s.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
                  {i + 1}
                </span>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}

      {/* Ball-by-Ball Feed */}
      {reversedBalls.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center">
          <p className="text-sm font-medium text-slate-300">Waiting for the next delivery...</p>
          <p className="mt-1 text-xs text-slate-500">
            Balls stream live every 2.5 seconds with AI commentary.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5" aria-label="Ball-by-ball commentary feed">
          {reversedBalls.map((ball) => {
            const badge = formatBallBadge(ball);
            return (
              <li
                key={ball.seq}
                className={`rounded-2xl border p-3.5 transition ${
                  ball.isWicket
                    ? 'border-rose-500/40 bg-rose-950/20'
                    : ball.runsBatter === 6
                      ? 'border-emerald-500/40 bg-emerald-950/20'
                      : ball.runsBatter === 4
                        ? 'border-indigo-500/40 bg-indigo-950/20'
                        : 'border-slate-800/80 bg-slate-900/60'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 pt-0.5">
                    <span
                      className={`inline-flex h-8 min-w-[2.25rem] items-center justify-center rounded-xl border px-1.5 text-xs font-bold tabular-nums ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                      {ball.overLabel}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-slate-200">
                        {ball.bowler} to {ball.batter}
                      </p>
                      <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                        #{ball.seq}
                      </span>
                    </div>

                    {ball.commentary ? (
                      <p className="mt-1 text-sm leading-snug text-slate-100">
                        {ball.commentary}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs italic text-slate-500">
                        Generating commentary...
                      </p>
                    )}

                    <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                      <span>
                        Score {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                      </span>
                      <span>RR {ball.scoreboard.runRate.toFixed(2)}</span>
                      {ball.extraType && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium uppercase text-amber-300">
                          {ball.extraType.replace('_', ' ')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
