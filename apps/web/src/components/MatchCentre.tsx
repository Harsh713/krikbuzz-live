'use client';

import { useEffect, useState, type KeyboardEvent } from 'react';
import { useMatchSocket } from '@/hooks/useMatchSocket';
import { api } from '@/lib/api';
import { DEFAULT_MATCH_ID } from '@/lib/config';
import type { PublicUser } from '@/lib/types';
import { AskTab } from './AskTab';
import { AuthModal } from './AuthModal';
import { ChatTab } from './ChatTab';
import { IconWifiOff } from './Icons';
import { LiveFeedTab } from './LiveFeedTab';
import { PredictTab } from './PredictTab';
import { ScoreboardHeader } from './ScoreboardHeader';
import { ScorecardTab } from './ScorecardTab';

type MobileTabId = 'live' | 'predict' | 'chat' | 'ask' | 'scorecard';
type LeftTabId = 'live' | 'scorecard';
type RightTabId = 'predict' | 'chat' | 'ask';

const MOBILE_TABS: Array<{ id: MobileTabId; label: string }> = [
  { id: 'live', label: 'Live' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

const LEFT_TABS: Array<{ id: LeftTabId; label: string }> = [
  { id: 'live', label: 'Live Feed' },
  { id: 'scorecard', label: 'Scorecard' },
];

const RIGHT_TABS: Array<{ id: RightTabId; label: string }> = [
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

const TOKEN_STORAGE_KEY = 'krikbuzz:token';

function UnderlineTabBar<T extends string>({
  tabs,
  active,
  onSelect,
  ariaLabel,
  idPrefix,
}: {
  tabs: Array<{ id: T; label: string }>;
  active: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
  idPrefix: string;
}) {
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const idx = tabs.findIndex((t) => t.id === active);
    if (e.key === 'ArrowRight') {
      onSelect(tabs[(idx + 1) % tabs.length].id);
    } else if (e.key === 'ArrowLeft') {
      onSelect(tabs[(idx - 1 + tabs.length) % tabs.length].id);
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className="flex gap-5 border-b border-[var(--kb-border)] overflow-x-auto"
    >
      {tabs.map((tab) => {
        const selected = active === tab.id;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            onClick={() => onSelect(tab.id)}
            className={`kb-focus -mb-px shrink-0 border-b-2 pb-2.5 text-xs font-medium tracking-tight transition-colors ${
              selected
                ? 'border-[var(--kb-accent)] text-[var(--kb-text)]'
                : 'border-transparent text-[var(--kb-text-muted)] hover:text-[var(--kb-text-secondary)]'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export function MatchCentre() {
  const [mobileTab, setMobileTab] = useState<MobileTabId>('live');
  const [leftTab, setLeftTab] = useState<LeftTabId>('live');
  const [rightTab, setRightTab] = useState<RightTabId>('predict');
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

  const loadingSkeleton = (
    <div className="space-y-3" aria-label="Loading match">
      <div className="h-24 animate-pulse rounded-[var(--kb-radius-md)] bg-[var(--kb-surface)]" />
      <div className="h-20 animate-pulse rounded-[var(--kb-radius-md)] bg-[var(--kb-surface)]" />
      <div className="h-20 animate-pulse rounded-[var(--kb-radius-md)] bg-[var(--kb-surface)]" />
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--kb-bg)] text-[var(--kb-text)]">
      <ScoreboardHeader
        match={match}
        balls={balls}
        connectionState={connectionState}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
      />

      {/* Offline & Error Banners */}
      <div className="mx-auto max-w-2xl px-4 lg:max-w-6xl lg:px-6">
        {connectionState === 'offline' && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-[var(--kb-radius-sm)] border border-[rgba(217,119,6,0.3)] bg-[var(--kb-extra-soft)] px-3 py-2 text-xs text-[var(--kb-extra)]"
          >
            <IconWifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Offline — showing cached scorecard. Missed balls will replay automatically.</span>
          </div>
        )}
        {error && connectionState !== 'offline' && (
          <div
            role="alert"
            className="mt-3 rounded-[var(--kb-radius-sm)] border border-[rgba(239,68,68,0.3)] bg-[var(--kb-wicket-soft)] px-3 py-2 text-xs text-[var(--kb-wicket)]"
          >
            {error}
          </div>
        )}
      </div>

      {/* Mobile single-column layout (< 1024px) */}
      <div className="mx-auto max-w-2xl px-4 pt-4 pb-[max(3rem,env(safe-area-inset-bottom))] lg:hidden">
        <UnderlineTabBar
          tabs={MOBILE_TABS}
          active={mobileTab}
          onSelect={setMobileTab}
          ariaLabel="Match sections"
          idPrefix="mobile"
        />

        <main className="mt-4">
          {loading && !match ? (
            loadingSkeleton
          ) : (
            <div
              role="tabpanel"
              id={`mobile-panel-${mobileTab}`}
              aria-labelledby={`mobile-tab-${mobileTab}`}
            >
              {mobileTab === 'live' && (
                <LiveFeedTab
                  match={match}
                  balls={balls}
                  summaries={summaries}
                  user={user}
                  token={token}
                />
              )}
              {mobileTab === 'scorecard' && (
                <ScorecardTab matchId={DEFAULT_MATCH_ID} lastSeq={match?.lastSeq ?? 0} />
              )}
              {mobileTab === 'predict' && (
                <PredictTab
                  match={match}
                  leaderboard={leaderboard}
                  lastOverBanner={lastOverBanner}
                  user={user}
                  token={token}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {mobileTab === 'chat' && (
                <ChatTab
                  matchId={DEFAULT_MATCH_ID}
                  messages={chat}
                  user={user}
                  token={token}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {mobileTab === 'ask' && (
                <AskTab matchId={DEFAULT_MATCH_ID} token={token} />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Desktop 2-column editorial broadcast layout (>= 1024px) */}
      <main className="mx-auto hidden max-w-6xl grid-cols-[minmax(0,1.25fr)_minmax(360px,0.75fr)] gap-8 px-6 pt-5 pb-16 lg:grid">
        {/* Main column: Live Feed / Scorecard */}
        <section className="min-w-0">
          <UnderlineTabBar
            tabs={LEFT_TABS}
            active={leftTab}
            onSelect={setLeftTab}
            ariaLabel="Match feed and scorecard"
            idPrefix="left"
          />
          <div
            className="mt-4"
            role="tabpanel"
            id={`left-panel-${leftTab}`}
            aria-labelledby={`left-tab-${leftTab}`}
          >
            {loading && !match ? (
              loadingSkeleton
            ) : leftTab === 'live' ? (
              <LiveFeedTab
                match={match}
                balls={balls}
                summaries={summaries}
                user={user}
                token={token}
              />
            ) : (
              <ScorecardTab matchId={DEFAULT_MATCH_ID} lastSeq={match?.lastSeq ?? 0} />
            )}
          </div>
        </section>

        {/* Sticky side rail: Predict / Chat / Ask */}
        <aside className="min-w-0">
          <div className="sticky top-[148px]">
            <UnderlineTabBar
              tabs={RIGHT_TABS}
              active={rightTab}
              onSelect={setRightTab}
              ariaLabel="Interactive match tools"
              idPrefix="right"
            />
            <div
              className="mt-4"
              role="tabpanel"
              id={`right-panel-${rightTab}`}
              aria-labelledby={`right-tab-${rightTab}`}
            >
              {rightTab === 'predict' && (
                <PredictTab
                  match={match}
                  leaderboard={leaderboard}
                  lastOverBanner={lastOverBanner}
                  user={user}
                  token={token}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {rightTab === 'chat' && (
                <ChatTab
                  matchId={DEFAULT_MATCH_ID}
                  messages={chat}
                  user={user}
                  token={token}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {rightTab === 'ask' && (
                <AskTab matchId={DEFAULT_MATCH_ID} token={token} />
              )}
            </div>
          </div>
        </aside>
      </main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
