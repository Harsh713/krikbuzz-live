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
    return <div className="h-48 animate-pulse rounded-2xl bg-slate-900" />;
  }

  if (error || !scorecard) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
        {error ?? 'Scorecard unavailable.'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {scorecard.innings.map((inn) => (
        <section
          key={inn.innings}
          className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-4"
        >
          <div className="flex items-baseline justify-between gap-2 border-b border-slate-800 pb-2.5">
            <h2 className="text-sm font-bold text-white">
              Innings {inn.innings} · {inn.team}
            </h2>
            <span className="text-sm font-bold text-emerald-400 tabular-nums">
              {inn.runs}/{inn.wickets} ({inn.overs} ov) · RR {inn.runRate.toFixed(2)}
            </span>
          </div>

          {/* Batting */}
          <div>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Batting
            </h3>
            {inn.batting.length === 0 ? (
              <p className="text-xs text-slate-500">No deliveries bowled yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                      <th className="pb-1.5 pr-2">Batter</th>
                      <th className="pb-1.5 px-1.5 text-right">R</th>
                      <th className="pb-1.5 px-1.5 text-right">B</th>
                      <th className="pb-1.5 px-1.5 text-right">4s</th>
                      <th className="pb-1.5 px-1.5 text-right">6s</th>
                      <th className="pb-1.5 pl-1.5 text-right">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {inn.batting.map((b) => (
                      <tr key={b.player}>
                        <td className="py-2 pr-2">
                          <div className="font-medium text-slate-100">{b.player}</div>
                          <div className="text-[10px] text-slate-500">
                            {b.isOut ? b.dismissal : 'not out'}
                          </div>
                        </td>
                        <td className="py-2 px-1.5 text-right font-bold text-white tabular-nums">
                          {b.runs}
                        </td>
                        <td className="py-2 px-1.5 text-right text-slate-400 tabular-nums">
                          {b.ballsFaced}
                        </td>
                        <td className="py-2 px-1.5 text-right text-slate-400 tabular-nums">
                          {b.fours}
                        </td>
                        <td className="py-2 px-1.5 text-right text-slate-400 tabular-nums">
                          {b.sixes}
                        </td>
                        <td className="py-2 pl-1.5 text-right text-slate-300 tabular-nums">
                          {b.strikeRate.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-[11px] text-slate-400 tabular-nums">
              Extras: <strong className="text-slate-200">{inn.extras.total}</strong> (W{' '}
              {inn.extras.wides}, NB {inn.extras.noBalls}, B {inn.extras.byes}, LB{' '}
              {inn.extras.legByes})
            </p>
          </div>

          {/* Bowling */}
          {inn.bowling.length > 0 && (
            <div>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Bowling · {inn.bowlingTeam}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                      <th className="pb-1.5 pr-2">Bowler</th>
                      <th className="pb-1.5 px-1.5 text-right">O</th>
                      <th className="pb-1.5 px-1.5 text-right">R</th>
                      <th className="pb-1.5 px-1.5 text-right">W</th>
                      <th className="pb-1.5 pl-1.5 text-right">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {inn.bowling.map((bw) => (
                      <tr key={bw.player}>
                        <td className="py-2 pr-2 font-medium text-slate-100">{bw.player}</td>
                        <td className="py-2 px-1.5 text-right text-slate-400 tabular-nums">
                          {bw.overs}
                        </td>
                        <td className="py-2 px-1.5 text-right text-slate-300 tabular-nums">
                          {bw.runsConceded}
                        </td>
                        <td className="py-2 px-1.5 text-right font-bold text-rose-300 tabular-nums">
                          {bw.wickets}
                        </td>
                        <td className="py-2 pl-1.5 text-right text-slate-300 tabular-nums">
                          {bw.economy.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Over-by-over summary */}
          {inn.oversSummary.length > 0 && (
            <div>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Over by Over
              </h3>
              <div className="flex flex-wrap gap-2">
                {inn.oversSummary.map((o) => (
                  <div
                    key={o.over}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs tabular-nums"
                  >
                    <span className="text-slate-400">Ov {o.over}:</span>{' '}
                    <strong className="text-white">{o.runs}r</strong>{' '}
                    {o.wickets > 0 && (
                      <span className="text-rose-400 font-semibold">{o.wickets}w</span>
                    )}{' '}
                    <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">
                      {o.bucket}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
