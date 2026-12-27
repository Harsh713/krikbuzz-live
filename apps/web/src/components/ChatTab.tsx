'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import type { ChatMessage, PublicUser } from '@/lib/types';
import { IconArrowUp } from './Icons';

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
          setError({ kind: 'mod', text: `Blocked: ${err.message}` });
        } else if (err.status === 429) {
          setError({
            kind: 'rate',
            text: `Rate limit reached. Try again in ${err.retryAfterSeconds ?? 5}s.`,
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
    <section className="flex flex-col overflow-hidden rounded-[var(--kb-radius-md)] border border-[var(--kb-border)] bg-[var(--kb-surface)]">
      <div className="flex items-center justify-between border-b border-[var(--kb-border)] px-4 py-2.5">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
          Fan chat
        </h2>
        <span className="font-mono text-[10px] text-[var(--kb-text-muted)]">
          Moderated · 5 / 10s
        </span>
      </div>

      <div
        className="max-h-[46vh] min-h-[260px] space-y-3 overflow-y-auto px-4 py-3.5"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <p className="py-12 text-center text-xs text-[var(--kb-text-muted)]">
            No messages yet.
          </p>
        ) : (
          messages.map((m) => {
            const isMine = m.userId === user?.id;
            return (
              <div key={m.id} className="kb-enter text-[13px]">
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-xs font-medium ${
                      isMine ? 'text-[var(--kb-accent)]' : 'text-[var(--kb-text-secondary)]'
                    }`}
                  >
                    {isMine ? 'You' : m.userName}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--kb-text-muted)] tabular-nums">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-0.5 break-words leading-snug text-[var(--kb-text)]">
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
          className="mx-3 mb-2 rounded-[var(--kb-radius-sm)] border px-3 py-2 text-xs"
          style={{
            borderColor:
              error.kind === 'mod' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(217, 119, 6, 0.3)',
            backgroundColor:
              error.kind === 'mod' ? 'var(--kb-wicket-soft)' : 'var(--kb-extra-soft)',
            color: error.kind === 'mod' ? 'var(--kb-wicket)' : 'var(--kb-extra)',
          }}
        >
          {error.text}
        </div>
      )}

      {/* 21st.dev-inspired embedded prompt bar */}
      <form onSubmit={handleSubmit} className="border-t border-[var(--kb-border)] p-3">
        <label htmlFor="chat-input" className="sr-only">
          Message fan chat
        </label>
        <div className="flex items-center gap-2 rounded-[var(--kb-radius-md)] border border-[var(--kb-border-strong)] bg-[var(--kb-bg)] px-2.5 py-1.5 focus-within:border-[var(--kb-accent)]">
          <input
            id="chat-input"
            type="text"
            maxLength={280}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? 'Write a message…' : 'Sign in to chat…'}
            className="min-w-0 flex-1 bg-transparent px-1 py-1 text-base text-[var(--kb-text)] placeholder-[var(--kb-text-muted)] focus:outline-none sm:text-sm"
          />
          <button
            type="submit"
            disabled={sending || (Boolean(user) && text.trim().length === 0)}
            aria-label={user ? 'Send message' : 'Sign in to send'}
            className="kb-focus inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--kb-radius-sm)] bg-[var(--kb-text)] text-[var(--kb-bg)] transition-opacity hover:opacity-90 disabled:opacity-30"
          >
            <IconArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </section>
  );
}
