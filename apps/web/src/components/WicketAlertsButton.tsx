'use client';

import { useEffect, useState } from 'react';
import { API_URL, DEFAULT_MATCH_ID } from '@/lib/config';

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
    const t = setTimeout(() => setNote(null), 4000);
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
        setNote('Wicket alerts turned off.');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNote('Allow notifications in browser settings to receive wicket alerts.');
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
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: subJson.keys,
        }),
      });
      if (!saveRes.ok) throw new Error('Failed to save push subscription');

      setSubscribed(true);
      setNote('Wicket alerts enabled! You will be notified on every wicket.');
    } catch {
      setNote('Could not enable wicket alerts right now.');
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
        aria-label={subscribed ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
        title={subscribed ? 'Wicket alerts ON (tap to disable)' : 'Get push alerts on wickets'}
        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-50 ${
          subscribed
            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
        }`}
      >
        <span aria-hidden="true">{subscribed ? '🔔' : '🔕'}</span>
        <span className="hidden sm:inline">{subscribed ? 'Alerts On' : 'Wickets'}</span>
      </button>

      {note && (
        <div
          role="status"
          className="absolute right-0 top-9 z-40 w-56 rounded-xl border border-slate-700 bg-slate-950/95 px-3 py-2 text-[11px] text-slate-200 shadow-xl"
        >
          {note}
        </div>
      )}
    </div>
  );
}
