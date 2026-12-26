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
  '0-5': { label: '0–5 runs', hint: 'Quiet over' },
  '6-10': { label: '6–10 runs', hint: 'Balanced over' },
  '11+': { label: '11+ runs', hint: 'Big over!' },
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
    return <div className="h-40 animate-pulse rounded-2xl bg-slate-900" />;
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
        text: `Locked in ${bucket} runs for Innings ${targetInnings}, Over ${targetOver}!`,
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
        <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/30 px-4 py-3 text-xs text-indigo-200">
          Over {lastOverBanner.over} (Inn {lastOverBanner.innings}) scored:{' '}
          <strong className="text-white tabular-nums">{lastOverBanner.actualRuns} runs</strong> →
          bucket <strong className="text-amber-300">{lastOverBanner.actualBucket}</strong>.
          Leaderboard updated!
        </div>
      )}

      {/* Next-Over Predictor */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Predict Next Over Runs</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Exact match <strong className="text-emerald-400">+10 pts</strong> · Adjacent bucket{' '}
              <strong className="text-amber-300">+3 pts</strong>
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200 tabular-nums">
            Inn {targetInnings} · Over {targetOver}
          </span>
        </div>

        {!canPredictOver ? (
          <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-400">
            All overs in this innings have started. Next prediction opens when the next innings or
            match cycle starts.
          </p>
        ) : existingForTarget ? (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            You picked <strong className="text-white">{existingForTarget.bucket} runs</strong> for
            Over {targetOver}. Waiting for the over to finish...
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {PREDICTION_BUCKETS.map((bucket) => (
              <button
                key={bucket}
                type="button"
                disabled={submitting}
                onClick={() => void submitBucket(bucket)}
                className="flex flex-col items-center rounded-xl border border-slate-700 bg-slate-950 px-2 py-3 text-center transition hover:border-emerald-400 hover:bg-emerald-500/10 focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-50"
              >
                <span className="text-sm font-bold text-white">{BUCKET_META[bucket].label}</span>
                <span className="mt-0.5 text-[11px] text-slate-400">
                  {BUCKET_META[bucket].hint}
                </span>
              </button>
            ))}
          </div>
        )}

        {!user && (
          <p className="mt-3 text-xs text-slate-400">
            <button
              type="button"
              onClick={onOpenAuth}
              className="font-semibold text-emerald-400 underline underline-offset-2 hover:text-emerald-300"
            >
              Sign in
            </button>{' '}
            to lock in predictions and climb the leaderboard.
          </p>
        )}

        {feedback && (
          <p
            role="status"
            className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
              feedback.kind === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </section>

      {/* Live Leaderboard */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <h2 className="text-sm font-bold text-white">Live Leaderboard</h2>
        {leaderboard.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            No predictions yet this cycle. Be the first to call Over {targetOver}!
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="pb-2 pr-2">#</th>
                  <th className="pb-2 pr-2">Fan</th>
                  <th className="pb-2 pr-2 text-right">Exact</th>
                  <th className="pb-2 text-right">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {leaderboard.map((entry) => (
                  <tr
                    key={entry.userId}
                    className={entry.userId === user?.id ? 'bg-emerald-500/5' : ''}
                  >
                    <td className="py-2.5 pr-2 font-bold text-slate-400 tabular-nums">
                      {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : entry.rank}
                    </td>
                    <td className="py-2.5 pr-2 font-medium text-slate-100">
                      {entry.name}
                      {entry.userId === user?.id && (
                        <span className="ml-1.5 text-[10px] font-semibold text-emerald-400">
                          (You)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-right text-slate-400 tabular-nums">
                      {entry.exactHits}/{entry.predictionsCount}
                    </td>
                    <td className="py-2.5 text-right text-sm font-bold text-emerald-400 tabular-nums">
                      {entry.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* My Predictions History */}
      {myPredictions.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <h2 className="text-sm font-bold text-white">Your Predictions</h2>
          <ul className="mt-3 space-y-2">
            {myPredictions.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <span className="text-slate-300 tabular-nums">
                  Inn {p.innings}, Over {p.over} · Picked{' '}
                  <strong className="text-white">{p.bucket}</strong>
                </span>
                {p.points !== null ? (
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold tabular-nums ${
                      p.points === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.points === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {p.actualRuns} runs · +{p.points}
                  </span>
                ) : (
                  <span className="text-slate-500">Pending</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
