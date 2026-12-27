'use client';

import { useCallback, useEffect, useState } from 'react';
import { PREDICTION_BUCKETS } from '@krikbuzz/shared';
import { api, ApiError } from '@/lib/api';
import type {
  LeaderboardEntry,
  MatchSummary,
  PredictionBucket,
  PredictionDto,
  PublicUser,
} from '@/lib/types';
import { IconCheck } from './Icons';

interface Props {
  match: MatchSummary | null;
  leaderboard: LeaderboardEntry[];
  lastOverBanner: {
    innings: 1 | 2;
    over: number;
    actualRuns: number;
    actualBucket: string;
  } | null;
  user: PublicUser | null;
  token: string | null;
  onOpenAuth: () => void;
}

const BUCKET_META: Record<PredictionBucket, { label: string; hint: string }> = {
  '0-5': { label: '0–5', hint: 'Quiet' },
  '6-10': { label: '6–10', hint: 'Steady' },
  '11+': { label: '11+', hint: 'Big over' },
};

export function PredictTab({
  match,
  leaderboard,
  lastOverBanner,
  user,
  token,
  onOpenAuth,
}: Props) {
  const [myPredictions, setMyPredictions] = useState<PredictionDto[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadMyPredictions = useCallback(async () => {
    if (!match || !token) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(match.id, token);
      setMyPredictions(res.predictions);
    } catch {
      // ignore transient error
    }
  }, [match, token]);

  useEffect(() => {
    void loadMyPredictions();
  }, [loadMyPredictions, lastOverBanner]);

  if (!match) {
    return <div className="h-44 animate-pulse rounded-[var(--kb-radius-md)] bg-[var(--kb-surface)]" />;
  }

  const targetInnings: 1 | 2 =
    match.status === 'innings_break' ? 2 : match.currentInnings === 2 ? 2 : 1;
  const targetOver =
    match.status === 'innings_break' ? 1 : match.nextPredictionOver;
  const canPredictOver =
    match.status !== 'completed' && targetOver >= 1 && targetOver <= match.oversPerSide;

  const existingForTarget = myPredictions.find(
    (p) => p.innings === targetInnings && p.over === targetOver,
  );

  async function submitBucket(bucket: PredictionBucket) {
    if (!match) return;
    if (!token) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await api.createPrediction(match.id, token, {
        innings: targetInnings,
        over: targetOver,
        bucket,
      });
      setFeedback({
        kind: 'ok',
        text: `Picked ${bucket} runs for Innings ${targetInnings}, Over ${targetOver}.`,
      });
      await loadMyPredictions();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not submit prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {lastOverBanner && (
        <div className="kb-enter rounded-[var(--kb-radius-md)] border border-[var(--kb-border-strong)] bg-[var(--kb-surface)] px-3.5 py-2.5 text-xs text-[var(--kb-text-secondary)]">
          Over {lastOverBanner.over} finished at{' '}
          <strong className="font-mono font-medium text-[var(--kb-text)]">
            {lastOverBanner.actualRuns} runs
          </strong>{' '}
          ({lastOverBanner.actualBucket}). Rankings updated.
        </div>
      )}

      {/* Next-Over Predictor */}
      <section className="rounded-[var(--kb-radius-md)] border border-[var(--kb-border)] bg-[var(--kb-surface)] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--kb-text)]">Over runs prediction</h2>
            <p className="mt-0.5 text-xs text-[var(--kb-text-muted)]">
              Exact +10 · Adjacent +3 · Locks on first ball
            </p>
          </div>
          <span className="shrink-0 rounded-[var(--kb-radius-sm)] border border-[var(--kb-border)] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--kb-text-secondary)] tabular-nums">
            I{targetInnings} · O{targetOver}
          </span>
        </div>

        {!canPredictOver ? (
          <p className="mt-4 rounded-[var(--kb-radius-sm)] border border-[var(--kb-border)] bg-[var(--kb-bg)] px-3 py-2.5 text-xs text-[var(--kb-text-muted)]">
            All overs in this innings have started.
          </p>
        ) : existingForTarget ? (
          <div className="mt-4 flex items-center gap-2 rounded-[var(--kb-radius-sm)] border border-[rgba(16,185,129,0.28)] bg-[var(--kb-accent-soft)] px-3 py-2.5 text-xs text-[var(--kb-accent)]">
            <IconCheck className="h-3.5 w-3.5 shrink-0" />
            <span>
              Locked in <strong className="font-mono font-semibold">{existingForTarget.bucket}</strong>{' '}
              runs for Over {targetOver}.
            </span>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {PREDICTION_BUCKETS.map((bucket) => (
              <button
                key={bucket}
                type="button"
                disabled={submitting}
                onClick={() => void submitBucket(bucket)}
                className="kb-focus flex flex-col items-center rounded-[var(--kb-radius-sm)] border border-[var(--kb-border-strong)] bg-[var(--kb-bg)] px-2 py-3 text-center transition-colors hover:border-[var(--kb-accent)] hover:bg-[var(--kb-accent-soft)] disabled:opacity-45"
              >
                <span className="font-mono text-sm font-semibold text-[var(--kb-text)]">
                  {BUCKET_META[bucket].label}
                </span>
                <span className="mt-0.5 text-[11px] text-[var(--kb-text-muted)]">
                  {BUCKET_META[bucket].hint}
                </span>
              </button>
            ))}
          </div>
        )}

        {!user && (
          <p className="mt-3 text-xs text-[var(--kb-text-muted)]">
            <button
              type="button"
              onClick={onOpenAuth}
              className="kb-focus font-medium text-[var(--kb-text)] underline underline-offset-4 hover:text-[var(--kb-accent)]"
            >
              Sign in
            </button>{' '}
            to save predictions.
          </p>
        )}

        {feedback && (
          <p
            role="status"
            className="mt-3 rounded-[var(--kb-radius-sm)] border px-3 py-2 text-xs"
            style={{
              borderColor:
                feedback.kind === 'ok'
                  ? 'rgba(16, 185, 129, 0.3)'
                  : 'rgba(239, 68, 68, 0.3)',
              backgroundColor:
                feedback.kind === 'ok' ? 'var(--kb-accent-soft)' : 'var(--kb-wicket-soft)',
              color: feedback.kind === 'ok' ? 'var(--kb-accent)' : 'var(--kb-wicket)',
            }}
          >
            {feedback.text}
          </p>
        )}
      </section>

      {/* Leaderboard */}
      <section className="overflow-hidden rounded-[var(--kb-radius-md)] border border-[var(--kb-border)] bg-[var(--kb-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--kb-border)] px-4 py-2.5">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
            Leaderboard
          </h2>
          <span className="font-mono text-[10px] text-[var(--kb-text-muted)] tabular-nums">
            {leaderboard.length} fans
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-[var(--kb-text-muted)]">
            No scored predictions in this match yet.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--kb-border)] font-mono text-[10px] uppercase tracking-wider text-[var(--kb-text-muted)]">
                <th className="py-2 pl-4 pr-2 font-medium">#</th>
                <th className="py-2 pr-2 font-medium">Fan</th>
                <th className="py-2 pr-2 text-right font-medium">Exact</th>
                <th className="py-2 pl-2 pr-4 text-right font-medium">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kb-border)]">
              {leaderboard.map((entry) => {
                const isMe = entry.userId === user?.id;
                return (
                  <tr
                    key={entry.userId}
                    className={isMe ? 'bg-[var(--kb-accent-soft)]' : ''}
                  >
                    <td className="py-2.5 pl-4 pr-2 font-mono text-[11px] text-[var(--kb-text-muted)] tabular-nums">
                      {String(entry.rank).padStart(2, '0')}
                    </td>
                    <td className="py-2.5 pr-2 font-medium text-[var(--kb-text)]">
                      {entry.name}
                      {isMe && (
                        <span className="ml-1.5 font-mono text-[10px] text-[var(--kb-accent)]">
                          you
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-right font-mono text-[11px] text-[var(--kb-text-muted)] tabular-nums">
                      {entry.exactHits}/{entry.predictionsCount}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right font-mono text-xs font-semibold text-[var(--kb-text)] tabular-nums">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Personal history */}
      {myPredictions.length > 0 && (
        <section className="overflow-hidden rounded-[var(--kb-radius-md)] border border-[var(--kb-border)] bg-[var(--kb-surface)]">
          <div className="border-b border-[var(--kb-border)] px-4 py-2.5">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
              Your picks
            </h2>
          </div>
          <ul className="divide-y divide-[var(--kb-border)]">
            {myPredictions.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between px-4 py-2.5 text-xs"
              >
                <span className="font-mono text-[11px] text-[var(--kb-text-secondary)] tabular-nums">
                  I{p.innings}·O{p.over}{' '}
                  <span className="text-[var(--kb-text)]">{p.bucket}</span>
                </span>
                {p.points !== null ? (
                  <span
                    className="font-mono text-[11px] font-medium tabular-nums"
                    style={{
                      color:
                        p.points === 10
                          ? 'var(--kb-accent)'
                          : p.points === 3
                            ? 'var(--kb-extra)'
                            : 'var(--kb-text-muted)',
                    }}
                  >
                    {p.actualRuns}r · +{p.points}
                  </span>
                ) : (
                  <span className="text-[11px] text-[var(--kb-text-muted)]">Pending</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
