'use client';

import { useEffect, useState, type KeyboardEvent } from 'react';
import { useMatchSocket } from '@/hooks/useMatchSocket';
import { api } from '@/lib/api';
import { DEFAULT_MATCH_ID } from '@/lib/config';
import type { PublicUser } from '@/lib/types';
import { AskTab } from './AskTab';
import { AuthModal } from './AuthModal';
import { ChatTab } from './ChatTab';
import { LiveFeedTab } from './LiveFeedTab';
import { PredictTab } from './PredictTab';
import { ScoreboardHeader } from './ScoreboardHeader';
import { ScorecardTab } from './ScorecardTab';

type TabId = 'live' | 'predict' | 'chat' | 'ask' | 'scorecard';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'live', label: 'Live' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask AI' },
  { id: 'scorecard', label: 'Card' },
];

const TOKEN_STORAGE_KEY = 'krikbuzz:token';

export function MatchCentre() {
  const [activeTab, setActiveTab] = useState<TabId>('live');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const {
    match,
    balls,
    chat,
    leaderboard,
    summaries,
    lastOverBanner,
    connectionState,
    loading,
    error,
  } = useMatchSocket(DEFAULT_MATCH_ID);

  // Restore auth token cleanly
  useEffect(() => {
    const saved = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!saved) return;
    setToken(saved);
    void api
      .me(saved)
      .then((res) => setUser(res.user))
      .catch(() => {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setToken(null);
        setUser(null);
      });
  }, []);

  // Register offline PWA service worker (Bonus B2)
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

  function handleAuthenticated(nextToken: string, nextUser: PublicUser) {
    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (e.key === 'ArrowRight') {
      setActiveTab(TABS[(idx + 1) % TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      setActiveTab(TABS[(idx - 1 + TABS.length) % TABS.length].id);
    }
  }

  return (
    <div className="min-h-screen bg-[#060a14] text-slate-100">
      <ScoreboardHeader
        match={match}
        balls={balls}
        connectionState={connectionState}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
      />

      {/* Offline / Error Banners */}
      <div className="mx-auto max-w-2xl px-4">
        {connectionState === 'offline' && (
          <div
            role="status"
            className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
          >
            You appear offline. Showing your cached scorecard — missed balls will replay
            automatically once you reconnect.
          </div>
        )}
        {error && connectionState !== 'offline' && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200"
          >
            {error}
          </div>
        )}
      </div>

      {/* Tab Bar */}
      <nav
        aria-label="Match centre sections"
        className="mx-auto mt-3 max-w-2xl px-4"
      >
        <div
          role="tablist"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-5 gap-1 rounded-2xl border border-slate-800/80 bg-slate-900/70 p-1"
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-xl py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                  selected
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content */}
      <main className="mx-auto max-w-2xl px-4 py-4 pb-12">
        {loading && !match ? (
          <div className="space-y-3" aria-label="Loading match">
            <div className="h-24 animate-pulse rounded-2xl bg-slate-900" />
            <div className="h-20 animate-pulse rounded-2xl bg-slate-900" />
            <div className="h-20 animate-pulse rounded-2xl bg-slate-900" />
          </div>
        ) : (
          <div
            role="tabpanel"
            id={`panel-${activeTab}`}
            aria-labelledby={`tab-${activeTab}`}
          >
            {activeTab === 'live' && (
              <LiveFeedTab
                match={match}
                balls={balls}
                summaries={summaries}
                user={user}
                token={token}
              />
            )}
            {activeTab === 'predict' && (
              <PredictTab
                match={match}
                leaderboard={leaderboard}
                lastOverBanner={lastOverBanner}
                user={user}
                token={token}
                onOpenAuth={() => setAuthOpen(true)}
              />
            )}
            {activeTab === 'chat' && (
              <ChatTab
                matchId={DEFAULT_MATCH_ID}
                messages={chat}
                user={user}
                token={token}
                onOpenAuth={() => setAuthOpen(true)}
              />
            )}
            {activeTab === 'ask' && (
              <AskTab matchId={DEFAULT_MATCH_ID} token={token} />
            )}
            {activeTab === 'scorecard' && (
              <ScorecardTab matchId={DEFAULT_MATCH_ID} lastSeq={match?.lastSeq ?? 0} />
            )}
          </div>
        )}
      </main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
