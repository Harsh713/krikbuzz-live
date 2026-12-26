'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import type { ChatMessage, PublicUser } from '@/lib/types';

interface Props {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onOpenAuth: () => void;
}

export function ChatTab({ matchId, messages, user, token, onOpenAuth }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ kind: 'mod' | 'rate' | 'err'; text: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!token) {
      onOpenAuth();
      return;
    }

    setSending(true);
    setError(null);
    try {
      await api.postChat(matchId, token, trimmed);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setError({ kind: 'mod', text: `Blocked by moderation: ${err.message}` });
        } else if (err.status === 429) {
          setError({
            kind: 'rate',
            text: `Slow down! Max 5 messages per 10s. Try again in ${err.retryAfterSeconds ?? 5}s.`,
          });
        } else {
          setError({ kind: 'err', text: err.message });
        }
      } else {
        setError({ kind: 'err', text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/70">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-white">Fan Chat</h2>
          <p className="text-[11px] text-slate-400">
            AI moderated · Max 5 messages / 10 seconds
          </p>
        </div>
        <span className="text-[11px] text-slate-500 tabular-nums">{messages.length} msgs</span>
      </div>

      <div
        className="max-h-[46vh] min-h-[240px] space-y-2.5 overflow-y-auto px-4 py-3"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            No messages yet. Start the stadium roar!
          </p>
        ) : (
          messages.map((m) => {
            const isMine = m.userId === user?.id;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <span className="mb-0.5 text-[10px] font-medium text-slate-500">
                  {isMine ? 'You' : m.userName} ·{' '}
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <p
                  className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-sm ${
                    isMine
                      ? 'bg-emerald-500/20 text-emerald-50 border border-emerald-500/30'
                      : 'bg-slate-800/90 text-slate-100 border border-slate-700/60'
                  }`}
                >
                  {m.text}
                </p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-4 mb-2 rounded-xl border px-3 py-2 text-xs ${
            error.kind === 'mod'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
          }`}
        >
          {error.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-slate-800 p-3">
        <label htmlFor="chat-input" className="sr-only">
          Send a message to fan chat
        </label>
        <input
          id="chat-input"
          type="text"
          maxLength={280}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Cheer your team...' : 'Sign in to join fan chat...'}
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && text.trim().length === 0)}
          className="shrink-0 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-300"
        >
          {user ? (sending ? '...' : 'Send') : 'Sign in'}
        </button>
      </form>
    </section>
  );
}
