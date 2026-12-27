'use client';

import { useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import type { AskResponse } from '@/lib/types';
import { IconArrowUp, IconMic, IconStop } from './Icons';

interface Props {
  matchId: string;
  token: string | null;
}

interface QaTurn {
  id: string;
  question: string;
  response?: AskResponse;
  error?: string;
}

const SUGGESTIONS = [
  'Top scorer?',
  'Top wicket taker?',
  'Current run rate?',
  'Extras so far?',
  'Last ball?',
  'Weather in Mumbai?',
];

interface SpeechRecognitionResultEvent {
  results: ArrayLike<{
    isFinal?: boolean;
    0?: { transcript?: string };
  }>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function AskTab({ matchId, token }: Props) {
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<QaTurn[]>([]);
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const transcriptRef = useRef('');
  const submittedRef = useRef(false);

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || asking) return;

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setTurns((prev) => [...prev, { id, question: trimmed }]);
    setQuestion('');
    setAsking(true);

    try {
      const response = await api.askMatch(matchId, trimmed, token);
      setTurns((prev) =>
        prev.map((t) => (t.id === id ? { ...t, response } : t)),
      );
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                error: err instanceof ApiError ? err.message : 'Unable to answer right now.',
              }
            : t,
        ),
      );
    } finally {
      setAsking(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  function finishVoiceAndSubmit() {
    setListening(false);
    setVoiceNote(null);
    const finalText = transcriptRef.current.trim();
    transcriptRef.current = '';
    if (finalText.length >= 2 && !submittedRef.current) {
      submittedRef.current = true;
      setQuestion(finalText);
      void submitQuestion(finalText);
    }
  }

  function handleVoiceToggle() {
    setVoiceNote(null);
    if (listening) {
      // Stop listening — onend sends the final transcript exactly once
      recRef.current?.stop();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceNote('Voice input is supported in Chrome and Edge.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      transcriptRef.current = '';
      submittedRef.current = false;

      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript ?? '';
          if (piece) combined += piece;
        }
        const cleaned = combined.trim();
        transcriptRef.current = cleaned;
        setQuestion(cleaned);
      };

      rec.onerror = () => {
        transcriptRef.current = '';
        submittedRef.current = true;
        setVoiceNote('Microphone access denied or unavailable.');
        setListening(false);
      };

      rec.onend = () => {
        finishVoiceAndSubmit();
      };

      recRef.current = rec;
      setListening(true);
      setVoiceNote('Listening… pause or tap stop to send.');
      rec.start();
    } catch {
      setVoiceNote('Could not start voice input.');
      setListening(false);
    }
  }

  return (
    <section className="flex flex-col overflow-hidden rounded-[var(--kb-radius-md)] border border-[var(--kb-border)] bg-[var(--kb-surface)]">
      <div className="flex items-center justify-between border-b border-[var(--kb-border)] px-4 py-2.5">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--kb-text-muted)]">
          Ask the match
        </h2>
        <span className="font-mono text-[10px] text-[var(--kb-text-muted)]">
          Match stats only
        </span>
      </div>

      {/* Subtle suggestion row */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--kb-border)] px-4 py-2.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={asking}
            onClick={() => void submitQuestion(s)}
            className="kb-focus rounded-full border border-[var(--kb-border)] bg-[var(--kb-bg)] px-2.5 py-1 text-[11px] text-[var(--kb-text-secondary)] transition-colors hover:border-[var(--kb-border-strong)] hover:text-[var(--kb-text)] disabled:opacity-45"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Q&A thread */}
      <div
        className="max-h-[42vh] min-h-[200px] space-y-4 overflow-y-auto px-4 py-4"
        aria-live="polite"
      >
        {turns.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--kb-text-muted)]">
            Ask anything about the live match by typing or voice.
          </p>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="kb-enter space-y-1.5">
              <p className="text-xs font-medium text-[var(--kb-text-secondary)]">
                {turn.question}
              </p>

              {turn.error ? (
                <p className="text-xs text-[var(--kb-wicket)]">{turn.error}</p>
              ) : turn.response ? (
                <div className="border-l-2 pl-3" style={{ borderColor: turn.response.refused ? 'var(--kb-extra)' : 'var(--kb-accent)' }}>
                  <p className="text-[13.5px] leading-relaxed text-[var(--kb-text)]">
                    {turn.response.answer}
                  </p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-[var(--kb-text-muted)]">
                    {turn.response.refused ? 'Out of scope' : 'From match data'}
                    {turn.response.cached ? ' · Cached' : ''}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[var(--kb-text-muted)]">Checking match data…</p>
              )}
            </div>
          ))
        )}
      </div>

      {voiceNote && (
        <p className="px-4 pb-2 font-mono text-[11px] text-[var(--kb-text-secondary)]" role="status">
          {voiceNote}
        </p>
      )}

      {/* Embedded 21st.dev-inspired prompt + mic + send bar */}
      <form onSubmit={handleFormSubmit} className="border-t border-[var(--kb-border)] p-3">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <div className="flex items-center gap-1.5 rounded-[var(--kb-radius-md)] border border-[var(--kb-border-strong)] bg-[var(--kb-bg)] px-2.5 py-1.5 focus-within:border-[var(--kb-accent)]">
          <input
            id="ask-input"
            type="text"
            maxLength={300}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about score, wickets, overs…"
            className="min-w-0 flex-1 bg-transparent px-1 py-1 text-base text-[var(--kb-text)] placeholder-[var(--kb-text-muted)] focus:outline-none sm:text-sm"
          />
          <button
            type="button"
            onClick={handleVoiceToggle}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title={listening ? 'Stop listening' : 'Voice input'}
            className="kb-focus inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--kb-radius-sm)] border transition-colors"
            style={{
              borderColor: listening ? 'rgba(239, 68, 68, 0.45)' : 'var(--kb-border)',
              backgroundColor: listening ? 'var(--kb-wicket-soft)' : 'transparent',
              color: listening ? 'var(--kb-wicket)' : 'var(--kb-text-secondary)',
            }}
          >
            {listening ? <IconStop className="h-3 w-3" /> : <IconMic className="h-3.5 w-3.5" />}
          </button>
          <button
            type="submit"
            disabled={asking || question.trim().length < 2}
            aria-label="Send question"
            className="kb-focus inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--kb-radius-sm)] bg-[var(--kb-text)] text-[var(--kb-bg)] transition-opacity hover:opacity-90 disabled:opacity-30"
          >
            <IconArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </section>
  );
}
