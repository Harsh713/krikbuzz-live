'use client';

import { useEffect, useState } from 'react';
import { API_URL, DEFAULT_MATCH_ID } from '@/lib/config';
import { IconBell, IconBellOff } from './Icons';

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export function WicketAlertsButton({ matchId = DEFAULT_MATCH_ID }: { matchId?: string }) {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const ok =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(ok);
    if (!ok) return;

    navigator.serviceWorker
      .getRegistration('/sw.js')
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setSubscribed(true);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3800);
    return () => clearTimeout(t);
  }, [note]);

  async function toggleAlerts() {
    if (!supported) {
      setNote('Push notifications are not supported in this browser.');
      return;
    }

    setBusy(true);
    setNote(null);
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      if (subscribed) {
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          await fetch(`${API_URL}/api/matches/${matchId}/push/unsubscribe`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ endpoint: existing.endpoint }),
          }).catch(() => undefined);
          await existing.unsubscribe();
        }
        setSubscribed(false);
        setNote('Wicket alerts off');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNote('Enable notifications in browser settings to receive wicket alerts.');
        return;
      }

      const keyRes = await fetch(`${API_URL}/api/push/vapid-public-key`);
      if (!keyRes.ok) throw new Error('Could not fetch push key');
      const { publicKey } = (await keyRes.json()) as { publicKey: string };

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const subJson = subscription.toJSON();
      const saveRes = await fetch(`${API_URL}/api/matches/${matchId}/push/subscribe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ endpoint: subJson.endpoint, keys: subJson.keys }),
      });
      if (!saveRes.ok) throw new Error('Failed to save push subscription');

      setSubscribed(true);
      setNote('Wicket alerts on');
    } catch {
      setNote('Could not enable alerts right now.');
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return null;

  return (
    <div className="relative">
      <button
        type="button"
        disabled={busy}
        onClick={() => void toggleAlerts()}
        aria-pressed={subscribed}
        aria-label={subscribed ? 'Disable wicket push alerts' : 'Enable wicket push alerts'}
        title={subscribed ? 'Wicket alerts on' : 'Notify on wickets'}
        className="kb-focus inline-flex h-8 items-center gap-1.5 rounded-[var(--kb-radius-sm)] border px-2.5 text-xs font-medium transition-colors disabled:opacity-45"
        style={{
          borderColor: subscribed ? 'rgba(16, 185, 129, 0.35)' : 'var(--kb-border-strong)',
          backgroundColor: subscribed ? 'var(--kb-accent-soft)' : 'transparent',
          color: subscribed ? 'var(--kb-accent)' : 'var(--kb-text-secondary)',
        }}
      >
        {subscribed ? <IconBell className="h-3.5 w-3.5" /> : <IconBellOff className="h-3.5 w-3.5" />}
        <span className="hidden sm:inline">{subscribed ? 'Alerts' : 'Alerts'}</span>
      </button>

      {note && (
        <div
          role="status"
          className="kb-enter absolute right-0 top-10 z-40 whitespace-nowrap rounded-[var(--kb-radius-sm)] border border-[var(--kb-border-strong)] bg-[var(--kb-surface-elevated)] px-3 py-1.5 text-[11px] text-[var(--kb-text)] shadow-xl"
        >
          {note}
        </div>
      )}
    </div>
  );
}
