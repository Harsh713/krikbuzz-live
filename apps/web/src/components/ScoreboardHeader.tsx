'use client';

import type { CSSProperties } from 'react';
import type { ConnectionState } from '@/hooks/useMatchSocket';
import type { BallEvent, MatchSummary, PublicUser } from '@/lib/types';
import { RollingNumber } from './RollingNumber';
import { ThemeToggle } from './ThemeToggle';
import { WicketAlertsButton } from './WicketAlertsButton';

interface Props {
  match: MatchSummary | null;
  balls: BallEvent[];
  connectionState: ConnectionState;
  user: PublicUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function getBallBadgeStyle(ball: BallEvent): {
  label: string;
  style: CSSProperties;
} {
  if (ball.isWicket) {
    return {
      label: 'W',
      style: {
        backgroundColor: 'var(--kb-wicket)',
        color: '#ffffff',
        borderColor: 'transparent',
      },
    };
  }
  if (ball.extraType === 'wide') {
    return {
      label: 'WD',
      style: {
        backgroundColor: 'var(--kb-extra-soft)',
        color: 'var(--kb-extra)',
        borderColor: 'rgba(217, 119, 6, 0.25)',
      },
    };
  }
  if (ball.extraType === 'no_ball') {
    return {
      label: 'NB',
      style: {
        backgroundColor: 'var(--kb-extra-soft)',
        color: 'var(--kb-extra)',
        borderColor: 'rgba(217, 119, 6, 0.25)',
      },
    };
  }
  if (ball.extraType === 'bye') {
    return {
      label: `${ball.runsExtras}B`,
      style: {
        backgroundColor: 'var(--kb-surface-elevated)',
        color: 'var(--kb-text-secondary)',
        borderColor: 'var(--kb-border-strong)',
      },
    };
  }
  if (ball.extraType === 'leg_bye') {
    return {
      label: `${ball.runsExtras}LB`,
      style: {
        backgroundColor: 'var(--kb-surface-elevated)',
        color: 'var(--kb-text-secondary)',
        borderColor: 'var(--kb-border-strong)',
      },
    };
  }
  if (ball.runsBatter === 6) {
    return {
      label: '6',
      style: {
        backgroundColor: 'var(--kb-six)',
        color: 'var(--kb-accent-fg)',
        borderColor: 'transparent',
      },
    };
  }
  if (ball.runsBatter === 4) {
    return {
      label: '4',
      style: {
        backgroundColor: 'var(--kb-four)',
        color: '#ffffff',
        borderColor: 'transparent',
      },
    };
  }
  if (ball.runsBatter === 0) {
    return {
      label: '·',
      style: {
        backgroundColor: 'transparent',
        color: 'var(--kb-text-muted)',
        borderColor: 'var(--kb-border)',
      },
    };
  }
  return {
    label: String(ball.runsBatter),
    style: {
      backgroundColor: 'var(--kb-surface-elevated)',
      color: 'var(--kb-text)',
      borderColor: 'var(--kb-border)',
    },
  };
}

function StatusIndicator({ state }: { state: ConnectionState }) {
  const map: Record<ConnectionState, { color: string; label: string; pulse?: boolean }> = {
    live: { color: 'var(--kb-accent)', label: 'Live', pulse: true },
    connecting: { color: 'var(--kb-extra)', label: 'Connecting' },
    reconnecting: { color: 'var(--kb-extra)', label: 'Reconnecting' },
    offline: { color: 'var(--kb-wicket)', label: 'Offline' },
  };
  const s = map[state];
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--kb-text-secondary)]">
      <span
        className={`h-1.5 w-1.5 rounded-full ${s.pulse ? 'animate-pulse' : ''}`}
        style={{ backgroundColor: s.color }}
        aria-hidden="true"
      />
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
    <header className="sticky top-0 z-30 border-b border-[var(--kb-border)] bg-[var(--kb-bg)]/92 backdrop-blur-md">
      <div className="mx-auto max-w-2xl px-4 py-3 lg:max-w-6xl lg:px-6">
        {/* Top utility row */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex items-center gap-2">
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4 shrink-0 text-[var(--kb-text)]"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.75" />
                <path
                  d="M6.5 6.5c3.5 3.5 7.5 7.5 11 11"
                  stroke="var(--kb-accent)"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeDasharray="2.5 2.5"
                />
              </svg>
              <span className="text-[13px] font-semibold tracking-tight text-[var(--kb-text)]">
                Krikbuzz
              </span>
            </div>
            <span className="h-3.5 w-px bg-[var(--kb-border-strong)]" aria-hidden="true" />
            <StatusIndicator state={connectionState} />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <WicketAlertsButton matchId={match?.id ?? 'demo'} />
            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden text-xs text-[var(--kb-text-secondary)] sm:inline">
                  {user.name}
                  {user.role === 'admin' && (
                    <span className="ml-1.5 rounded bg-[var(--kb-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--kb-extra)]">
                      admin
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="kb-focus h-8 rounded-[var(--kb-radius-sm)] border border-[var(--kb-border-strong)] px-2.5 text-xs font-medium text-[var(--kb-text-secondary)] transition-colors hover:bg-[var(--kb-surface-hover)] hover:text-[var(--kb-text)]"
                >
                  Log out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="kb-focus h-8 rounded-[var(--kb-radius-sm)] bg-[var(--kb-text)] px-3 text-xs font-medium text-[var(--kb-bg)] transition-opacity hover:opacity-90"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Hero scoreboard row */}
        {match ? (
          <div
            className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-t border-[var(--kb-border)] pt-3"
            aria-live="polite"
            aria-atomic="true"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--kb-text-muted)]">
                <span>
                  {match.teamA} vs {match.teamB}
                </span>
                <span>·</span>
                <span>Inn {match.currentInnings}</span>
                <span>·</span>
                <span>{match.oversPerSide} ov</span>
              </div>

              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-base font-medium text-[var(--kb-text-secondary)]">
                  {match.battingTeam}
                </span>
                <span className="text-4xl font-semibold leading-none tracking-[-0.04em] text-[var(--kb-text)]">
                  <RollingNumber value={match.scoreboard.runs} />
                  <span className="text-[var(--kb-text-muted)]">/</span>
                  <RollingNumber value={match.scoreboard.wickets} />
                </span>
                <span className="font-mono text-sm text-[var(--kb-text-muted)] tabular-nums">
                  {match.scoreboard.overs}
                </span>
              </div>
            </div>

            {/* Right metrics & recent balls */}
            <div className="flex flex-wrap items-end gap-5">
              <div className="flex items-center gap-1" aria-label="Last six deliveries">
                {lastSix.map((ball) => {
                  const badge = getBallBadgeStyle(ball);
                  return (
                    <span
                      key={ball.seq}
                      title={`${ball.overLabel} — ${ball.bowler} to ${ball.batter}`}
                      style={badge.style}
                      className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-[5px] border px-1 font-mono text-[11px] font-medium tabular-nums"
                    >
                      {badge.label}
                    </span>
                  );
                })}
              </div>

              <div className="text-right">
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
                  CRR
                </p>
                <p className="font-mono text-sm font-semibold text-[var(--kb-text)] tabular-nums">
                  {match.scoreboard.runRate.toFixed(2)}
                </p>
              </div>
            </div>

            {/* Compact context line */}
            <div className="w-full text-xs text-[var(--kb-text-muted)]">
              {match.winner ? (
                <span className="font-medium text-[var(--kb-text)]">
                  {match.winner === 'Tie' ? 'Match tied' : `${match.winner} won`}
                </span>
              ) : match.status === 'innings_break' ? (
                <span>
                  Innings break · Target{' '}
                  <strong className="font-mono font-medium text-[var(--kb-text)]">
                    {match.targetRuns}
                  </strong>
                </span>
              ) : runsNeeded !== null ? (
                <span>
                  Target{' '}
                  <strong className="font-mono font-medium text-[var(--kb-text)]">
                    {match.targetRuns}
                  </strong>{' '}
                  · Need{' '}
                  <strong className="font-mono font-medium text-[var(--kb-accent)]">
                    {runsNeeded}
                  </strong>{' '}
                  to win
                </span>
              ) : (
                <span>Bowling: {match.bowlingTeam}</span>
              )}
            </div>
          </div>
        ) : (
          <div
            className="mt-3 h-14 animate-pulse rounded-[var(--kb-radius-md)] bg-[var(--kb-surface)]"
            aria-label="Loading match score"
          />
        )}
      </div>
    </header>
  );
}
