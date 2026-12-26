'use client';

import { useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import type { AskResponse } from '@/lib/types';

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
  'Who is the top scorer?',
  'Who is the top wicket taker?',
  'What is the current run rate?',
  'How many extras so far?',
  'What happened on the last ball?',
  'What is the weather in Mumbai?',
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
                error: err instanceof ApiError ? err.message : 'Unable to ask right now.',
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
      // Stop recording — onend will submit the completed transcript once!
      recRef.current?.stop();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceNote('Voice input is not supported in this browser. Try Chrome or Edge.');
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
        // Combine all recognized segments into the input box WITHOUT calling the API mid-sentence!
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
        setVoiceNote('Could not capture voice input. Check microphone permissions.');
        setListening(false);
      };

      rec.onend = () => {
        finishVoiceAndSubmit();
      };

      recRef.current = rec;
      setListening(true);
      setVoiceNote('Listening... speak your question, then pause or tap Stop.');
      rec.start();
    } catch {
      setVoiceNote('Could not start voice recognition.');
      setListening(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white">Ask the Match</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Grounded strictly in stored ball-by-ball stats · Never invents numbers
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
          Verified Stats
        </span>
      </div>

      {/* Suggestion chips */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={asking}
            onClick={() => void submitQuestion(s)}
            className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-400 hover:text-emerald-200 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Conversation turns */}
      <div className="mt-4 space-y-3" aria-live="polite">
        {turns.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-xs text-slate-500">
            Tap a suggestion or ask by typing or voice.
          </p>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="space-y-1.5">
              <p className="text-right text-xs font-medium text-emerald-200">
                <span className="inline-block rounded-2xl bg-emerald-500/15 border border-emerald-500/25 px-3 py-1.5">
                  {turn.question}
                </span>
              </p>

              {turn.error ? (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {turn.error}
                </p>
              ) : turn.response ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5">
                  <p className="text-sm leading-relaxed text-slate-100">
                    {turn.response.answer}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-[10px]">
                    {turn.response.refused ? (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold uppercase text-amber-300">
                        Out of scope · Refused
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold uppercase text-emerald-300">
                        Grounded in DB
                      </span>
                    )}
                    {turn.response.cached && (
                      <span className="text-slate-500">Cached for current ball</span>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs italic text-slate-500">Checking stored match data...</p>
              )}
            </div>
          ))
        )}
      </div>

      {voiceNote && (
        <p className="mt-3 text-xs text-amber-300" role="status">
          {voiceNote}
        </p>
      )}

      {/* Input + Voice Mic (Bonus B3) */}
      <form onSubmit={handleFormSubmit} className="mt-4 flex gap-2">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, stats, overs..."
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
        />
        <button
          type="button"
          onClick={handleVoiceToggle}
          aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
          title={listening ? 'Listening... tap to stop' : 'Voice Ask (Bonus B3)'}
          className={`shrink-0 rounded-xl border px-3 py-2 text-sm transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
            listening
              ? 'border-rose-400 bg-rose-500/20 text-rose-200 animate-pulse'
              : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-400'
          }`}
        >
          {listening ? '⏹' : '🎤'}
        </button>
        <button
          type="submit"
          disabled={asking || question.trim().length < 2}
          className="shrink-0 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-300"
        >
          Ask
        </button>
      </form>
    </section>
  );
}
