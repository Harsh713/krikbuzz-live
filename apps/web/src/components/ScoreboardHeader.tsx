'use client';

import type { ConnectionState } from '@/hooks/useMatchSocket';
import type { BallEvent, MatchSummary, PublicUser } from '@/lib/types';
import { WicketAlertsButton } from './WicketAlertsButton';

interface Props {
  match: MatchSummary | null;
  balls: BallEvent[];
  connectionState: ConnectionState;
  user: PublicUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function formatBallBadge(ball: BallEvent): { label: string; className: string } {
  if (ball.isWicket) {
    return { label: 'W', className: 'bg-rose-500 text-white border-rose-400/50' };
  }
  if (ball.extraType === 'wide') {
    return { label: 'WD', className: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
  }
  if (ball.extraType === 'no_ball') {
    return { label: 'NB', className: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
  }
  if (ball.extraType === 'bye') {
    return { label: `${ball.runsExtras}B`, className: 'bg-sky-500/20 text-sky-300 border-sky-500/40' };
  }
  if (ball.extraType === 'leg_bye') {
    return { label: `${ball.runsExtras}LB`, className: 'bg-sky-500/20 text-sky-300 border-sky-500/40' };
  }
  if (ball.runsBatter === 6) {
    return { label: '6', className: 'bg-emerald-500 text-slate-950 border-emerald-400/60 font-bold' };
  }
  if (ball.runsBatter === 4) {
    return { label: '4', className: 'bg-indigo-500 text-white border-indigo-400/60 font-bold' };
  }
  if (ball.runsBatter === 0) {
    return { label: '•', className: 'bg-slate-800 text-slate-400 border-slate-700' };
  }
  return {
    label: String(ball.runsBatter),
    className: 'bg-slate-800/90 text-slate-100 border-slate-700',
  };
}

function StatusPill({ state }: { state: ConnectionState }) {
  const styles: Record<ConnectionState, { dot: string; text: string; label: string }> = {
    live: {
      dot: 'bg-emerald-400 animate-pulse',
      text: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10',
      label: 'LIVE',
    },
    connecting: {
      dot: 'bg-amber-400 animate-pulse',
      text: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
      label: 'CONNECTING',
    },
    reconnecting: {
      dot: 'bg-amber-400 animate-pulse',
      text: 'text-amber-300 border-amber-500/30 bg-amber-500/10',
      label: 'RECONNECTING',
    },
    offline: {
      dot: 'bg-rose-400',
      text: 'text-rose-300 border-rose-500/30 bg-rose-500/10',
      label: 'OFFLINE CACHE',
    },
  };
  const s = styles[state];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wider ${s.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}

export function ScoreboardHeader({
  match,
  balls,
  connectionState,
  user,
  onOpenAuth,
  onLogout,
}: Props) {
  const lastSix = balls.slice(-6);
  const runsNeeded =
    match?.targetRuns !== null && match?.targetRuns !== undefined && match.currentInnings === 2
      ? Math.max(0, match.targetRuns - match.scoreboard.runs)
      : null;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060a14]/95 backdrop-blur-md">
      <div className="mx-auto max-w-2xl px-4 pt-3 pb-3">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 to-amber-500 text-xs font-black text-white shadow-lg shadow-rose-500/20"
              aria-hidden="true"
            >
              K
            </span>
            <span className="truncate text-sm font-bold tracking-tight text-white">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </span>
            <StatusPill state={connectionState} />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <WicketAlertsButton matchId={match?.id ?? 'demo'} />
            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs text-slate-300">
                  {user.name}
                  {user.role === 'admin' && (
                    <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                      Admin
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  Log out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-300"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Score hero */}
        {match ? (
          <div
            className="mt-3 flex items-end justify-between gap-3"
            aria-live="polite"
            aria-atomic="true"
          >
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                {match.teamA} vs {match.teamB} · Inn {match.currentInnings}
              </p>
              <div className="mt-0.5 flex items-baseline gap-2.5">
                <span className="text-lg font-semibold text-slate-200">{match.battingTeam}</span>
                <span className="text-3xl font-extrabold tracking-tight text-white tabular-nums">
                  {match.scoreboard.runs}/{match.scoreboard.wickets}
                </span>
                <span className="text-sm font-medium text-slate-400 tabular-nums">
                  ({match.scoreboard.overs} ov)
                </span>
              </div>
            </div>

            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Run Rate</p>
              <p className="text-lg font-bold text-emerald-400 tabular-nums">
                {match.scoreboard.runRate.toFixed(2)}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-3 h-12 animate-pulse rounded-xl bg-slate-900" aria-label="Loading score" />
        )}

        {/* Match status + recent 6 balls */}
        {match && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-300">
              {match.winner ? (
                <span className="font-semibold text-amber-300">
                  {match.winner === 'Tie' ? 'Match tied!' : `${match.winner} won!`}
                </span>
              ) : match.status === 'innings_break' ? (
                <span className="font-semibold text-amber-300">
                  Innings break · Target {match.targetRuns}
                </span>
              ) : runsNeeded !== null ? (
                <span>
                  Target <strong className="text-white tabular-nums">{match.targetRuns}</strong> · Need{' '}
                  <strong className="text-amber-300 tabular-nums">{runsNeeded}</strong> runs
                </span>
              ) : (
                <span className="text-slate-400">
                  Bowling: <strong className="text-slate-200">{match.bowlingTeam}</strong> · {match.oversPerSide} overs/side
                </span>
              )}
            </div>

            <div className="flex items-center gap-1" aria-label="Recent deliveries">
              {lastSix.length === 0 ? (
                <span className="text-[11px] text-slate-500">Waiting for first ball...</span>
              ) : (
                lastSix.map((ball) => {
                  const badge = formatBallBadge(ball);
                  return (
                    <span
                      key={ball.seq}
                      title={`Over ${ball.overLabel}: ${ball.batter} off ${ball.bowler}`}
                      className={`inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-md border px-1 text-[11px] font-semibold tabular-nums ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
