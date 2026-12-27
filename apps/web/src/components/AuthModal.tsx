'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import type { PublicUser } from '@/lib/types';
import { IconClose } from './Icons';

interface Props {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res =
        mode === 'signup'
          ? await api.signup(email, password, name)
          : await api.login(email, password);
      onAuthenticated(res.token, res.user);
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="kb-enter w-full max-w-sm rounded-[var(--kb-radius-lg)] border border-[var(--kb-border-strong)] bg-[var(--kb-surface)] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 id="auth-modal-title" className="text-base font-semibold tracking-tight text-[var(--kb-text)]">
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="kb-focus rounded-[var(--kb-radius-sm)] p-1 text-[var(--kb-text-muted)] transition-colors hover:bg-[var(--kb-surface-hover)] hover:text-[var(--kb-text)]"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex border-b border-[var(--kb-border)]">
          {(['login', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={`kb-focus -mb-px flex-1 border-b-2 pb-2 text-xs font-medium transition-colors ${
                mode === m
                  ? 'border-[var(--kb-text)] text-[var(--kb-text)]'
                  : 'border-transparent text-[var(--kb-text-muted)] hover:text-[var(--kb-text-secondary)]'
              }`}
            >
              {m === 'login' ? 'Log in' : 'Sign up'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-[var(--kb-text-secondary)]">
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav"
                className="kb-focus mt-1.5 w-full rounded-[var(--kb-radius-sm)] border border-[var(--kb-border-strong)] bg-[var(--kb-bg)] px-3 py-2 text-base text-[var(--kb-text)] placeholder-[var(--kb-text-muted)] sm:text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--kb-text-secondary)]">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="kb-focus mt-1.5 w-full rounded-[var(--kb-radius-sm)] border border-[var(--kb-border-strong)] bg-[var(--kb-bg)] px-3 py-2 text-base text-[var(--kb-text)] placeholder-[var(--kb-text-muted)] sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--kb-text-secondary)]">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="kb-focus mt-1.5 w-full rounded-[var(--kb-radius-sm)] border border-[var(--kb-border-strong)] bg-[var(--kb-bg)] px-3 py-2 text-base text-[var(--kb-text)] placeholder-[var(--kb-text-muted)] sm:text-sm"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-[var(--kb-radius-sm)] border border-[rgba(239,68,68,0.3)] bg-[var(--kb-wicket-soft)] px-3 py-2 text-xs text-[var(--kb-wicket)]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="kb-focus w-full rounded-[var(--kb-radius-sm)] bg-[var(--kb-text)] py-2.5 text-sm font-medium text-[var(--kb-bg)] transition-opacity hover:opacity-90 disabled:opacity-45"
          >
            {submitting
              ? 'Please wait…'
              : mode === 'login'
                ? 'Continue'
                : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  );
}
