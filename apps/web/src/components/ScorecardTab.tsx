'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { MatchScorecard } from '@/lib/types';

interface Props {
  matchId: string;
  lastSeq: number;
}

export function ScorecardTab({ matchId, lastSeq }: Props) {
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await api.getScorecard(matchId);
        if (active) {
          setScorecard(res.scorecard);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load scorecard.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [matchId, lastSeq]);

  if (loading) {
    return <div className="h-52 animate-pulse rounded-[var(--kb-radius-md)] bg-[var(--kb-surface)]" />;
  }

  if (error || !scorecard) {
    return (
      <div className="rounded-[var(--kb-radius-md)] border border-[rgba(239,68,68,0.3)] bg-[var(--kb-wicket-soft)] p-4 text-xs text-[var(--kb-wicket)]">
        {error ?? 'Scorecard unavailable.'}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {scorecard.innings.map((inn) => (
        <section
          key={inn.innings}
          className="overflow-hidden rounded-[var(--kb-radius-md)] border border-[var(--kb-border)] bg-[var(--kb-surface)]"
        >
          <div className="flex items-baseline justify-between gap-2 border-b border-[var(--kb-border)] px-4 py-3">
            <h2 className="text-sm font-semibold text-[var(--kb-text)]">
              {inn.team}
              <span className="ml-2 font-mono text-[10px] font-normal uppercase tracking-wider text-[var(--kb-text-muted)]">
                Inn {inn.innings}
              </span>
            </h2>
            <span className="font-mono text-xs font-medium text-[var(--kb-text)] tabular-nums">
              {inn.runs}/{inn.wickets}{' '}
              <span className="text-[var(--kb-text-muted)]">
                ({inn.overs}) · RR {inn.runRate.toFixed(2)}
              </span>
            </span>
          </div>

          {/* Batting table */}
          <div className="px-4 py-3">
            <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
              Batting
            </h3>
            {inn.batting.length === 0 ? (
              <p className="text-xs text-[var(--kb-text-muted)]">No deliveries yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--kb-border)] font-mono text-[10px] uppercase tracking-wider text-[var(--kb-text-muted)]">
                      <th className="pb-2 pr-2 font-medium">Batter</th>
                      <th className="px-2 pb-2 text-right font-medium">R</th>
                      <th className="px-2 pb-2 text-right font-medium">B</th>
                      <th className="px-2 pb-2 text-right font-medium">4s</th>
                      <th className="px-2 pb-2 text-right font-medium">6s</th>
                      <th className="pb-2 pl-2 text-right font-medium">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--kb-border)]">
                    {inn.batting.map((b) => (
                      <tr key={b.player}>
                        <td className="py-2.5 pr-2">
                          <div className="font-medium text-[var(--kb-text)]">{b.player}</div>
                          <div className="text-[11px] text-[var(--kb-text-muted)]">
                            {b.isOut ? b.dismissal : 'not out'}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono font-semibold text-[var(--kb-text)] tabular-nums">
                          {b.runs}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[var(--kb-text-muted)] tabular-nums">
                          {b.ballsFaced}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[var(--kb-text-muted)] tabular-nums">
                          {b.fours}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[var(--kb-text-muted)] tabular-nums">
                          {b.sixes}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-[var(--kb-text-secondary)] tabular-nums">
                          {b.strikeRate.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 font-mono text-[11px] text-[var(--kb-text-muted)] tabular-nums">
              Extras {inn.extras.total} (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b{' '}
              {inn.extras.byes}, lb {inn.extras.legByes})
            </p>
          </div>

          {/* Bowling table */}
          {inn.bowling.length > 0 && (
            <div className="border-t border-[var(--kb-border)] px-4 py-3">
              <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
                Bowling · {inn.bowlingTeam}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--kb-border)] font-mono text-[10px] uppercase tracking-wider text-[var(--kb-text-muted)]">
                      <th className="pb-2 pr-2 font-medium">Bowler</th>
                      <th className="px-2 pb-2 text-right font-medium">O</th>
                      <th className="px-2 pb-2 text-right font-medium">R</th>
                      <th className="px-2 pb-2 text-right font-medium">W</th>
                      <th className="pb-2 pl-2 text-right font-medium">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--kb-border)]">
                    {inn.bowling.map((bw) => (
                      <tr key={bw.player}>
                        <td className="py-2.5 pr-2 font-medium text-[var(--kb-text)]">
                          {bw.player}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[var(--kb-text-muted)] tabular-nums">
                          {bw.overs}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[var(--kb-text-secondary)] tabular-nums">
                          {bw.runsConceded}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono font-semibold text-[var(--kb-text)] tabular-nums">
                          {bw.wickets}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-[var(--kb-text-secondary)] tabular-nums">
                          {bw.economy.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Over-by-over strip */}
          {inn.oversSummary.length > 0 && (
            <div className="border-t border-[var(--kb-border)] px-4 py-3">
              <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
                Overs
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {inn.oversSummary.map((o) => (
                  <span
                    key={o.over}
                    className="rounded-[var(--kb-radius-sm)] border border-[var(--kb-border)] bg-[var(--kb-bg)] px-2.5 py-1 font-mono text-[11px] text-[var(--kb-text-secondary)] tabular-nums"
                  >
                    O{o.over}: <strong className="font-medium text-[var(--kb-text)]">{o.runs}</strong>
                    {o.wickets > 0 && (
                      <span className="ml-1 text-[var(--kb-wicket)]">{o.wickets}w</span>
                    )}{' '}
                    <span className="text-[var(--kb-text-muted)]">({o.bucket})</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
