'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { IconArrowUp, IconClose, IconMic } from './Icons';

interface Props {
  onSubmit: (question: string) => void | Promise<void>;
  disabled?: boolean;
  placeholder?: string;
}

interface SpeechRecognitionResultItem {
  isFinal?: boolean;
  0?: { transcript?: string };
}

interface SpeechRecognitionResultEvent {
  results: ArrayLike<SpeechRecognitionResultItem>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

const BAR_COUNT = 28;
const INITIAL_BARS = Array.from({ length: BAR_COUNT }, () => 0.14);

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VoiceBar({
  onSubmit,
  disabled = false,
  placeholder = 'Ask about score, wickets, overs…',
}: Props) {
  const [text, setText] = useState('');
  const [voiceMode, setVoiceMode] = useState<'idle' | 'listening' | 'ready'>('idle');
  const [transcript, setTranscript] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [bars, setBars] = useState<number[]>(INITIAL_BARS);
  const [note, setNote] = useState<string | null>(null);

  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const barsRef = useRef<number[]>([...INITIAL_BARS]);
  const transcriptRef = useRef('');
  const cancelledRef = useRef(false);

  const stopAudioEngine = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    barsRef.current = [...INITIAL_BARS];
    setBars(INITIAL_BARS);
  }, []);

  const stopRecognition = useCallback((abort = false) => {
    const rec = recRef.current;
    recRef.current = null;
    if (!rec) return;
    try {
      if (abort && typeof rec.abort === 'function') {
        rec.abort();
      } else {
        rec.stop();
      }
    } catch {
      // ignore already-stopped errors
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      stopRecognition(true);
      stopAudioEngine();
    };
  }, [stopAudioEngine, stopRecognition]);

  const startWaveform = useCallback(async () => {
    let analyser: AnalyserNode | null = null;
    let freqData: Uint8Array<ArrayBuffer> | null = null;

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelledRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const AudioCtx =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const node = ctx.createAnalyser();
          node.fftSize = 128;
          node.smoothingTimeConstant = 0.72;
          source.connect(node);
          audioCtxRef.current = ctx;
          analyser = node;
          freqData = new Uint8Array(new ArrayBuffer(node.frequencyBinCount));
        }
      } catch {
        // Fallback smoothly to synthetic breathing wave if analyser mic stream is blocked
      }
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      if (cancelledRef.current) return;

      const next: number[] = new Array(BAR_COUNT);
      if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        const step = Math.max(1, Math.floor(freqData.length / BAR_COUNT));
        for (let i = 0; i < BAR_COUNT; i++) {
          // Center-weighted symmetric energy looks clean & tactile
          const binIdx = Math.min(
            freqData.length - 1,
            Math.floor(Math.abs(i - (BAR_COUNT - 1) / 2) * step * 1.4),
          );
          const normalized = freqData[binIdx] / 255;
          const target = Math.max(0.12, Math.min(1, normalized * 1.25));
          next[i] = barsRef.current[i] + (target - barsRef.current[i]) * 0.35;
        }
      } else {
        const t = (now - startTime) / 1000;
        for (let i = 0; i < BAR_COUNT; i++) {
          const envelope = Math.sin((i / (BAR_COUNT - 1)) * Math.PI);
          const wave = 0.22 + 0.38 * envelope * (0.5 + 0.5 * Math.sin(t * 5.2 + i * 0.55));
          next[i] = wave;
        }
      }

      barsRef.current = next;
      setBars(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const startVoice = useCallback(() => {
    setNote(null);
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      setNote('Voice input is supported in Chrome and Edge.');
      return;
    }

    cancelledRef.current = false;
    transcriptRef.current = '';
    setTranscript('');
    setElapsed(0);
    setVoiceMode('listening');

    timerRef.current = setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);

    void startWaveform();

    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript ?? '';
          if (piece) combined += piece;
        }
        const cleaned = combined.replace(/\s+/g, ' ').trim();
        transcriptRef.current = cleaned;
        setTranscript(cleaned);
      };

      rec.onerror = (event) => {
        if (event?.error === 'aborted' || cancelledRef.current) return;
        stopAudioEngine();
        if (event?.error === 'not-allowed') {
          setNote('Microphone permission denied.');
        } else if (event?.error === 'no-speech') {
          setNote('No speech detected. Try again.');
        } else {
          setNote('Could not capture voice input.');
        }
        setVoiceMode('idle');
      };

      rec.onend = () => {
        stopAudioEngine();
        if (cancelledRef.current) return;
        const captured = transcriptRef.current.trim();
        if (captured.length > 0) {
          // Freeze captured transcript so user can review & tap Send (zero accidental mid-sentence sends!)
          setVoiceMode('ready');
        } else {
          setVoiceMode('idle');
        }
      };

      recRef.current = rec;
      rec.start();
    } catch {
      stopAudioEngine();
      setNote('Could not start voice input.');
      setVoiceMode('idle');
    }
  }, [startWaveform, stopAudioEngine]);

  const cancelVoice = useCallback(() => {
    cancelledRef.current = true;
    stopRecognition(true);
    stopAudioEngine();
    transcriptRef.current = '';
    setTranscript('');
    setElapsed(0);
    setNote(null);
    setVoiceMode('idle');
  }, [stopAudioEngine, stopRecognition]);

  const sendVoice = useCallback(() => {
    const captured = transcriptRef.current.trim();
    cancelledRef.current = true;
    stopRecognition(true);
    stopAudioEngine();
    transcriptRef.current = '';
    setTranscript('');
    setElapsed(0);
    setNote(null);
    setVoiceMode('idle');

    if (captured.length >= 2) {
      void onSubmit(captured);
    }
  }, [onSubmit, stopAudioEngine, stopRecognition]);

  const handleTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length < 2 || disabled) return;
    setText('');
    setNote(null);
    void onSubmit(trimmed);
  };

  const handleVoiceKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancelVoice();
    } else if (e.key === 'Enter' && transcript.trim().length >= 2) {
      e.preventDefault();
      sendVoice();
    }
  };

  const words = transcript ? transcript.split(' ') : [];

  return (
    <div className="space-y-1.5">
      {voiceMode === 'idle' ? (
        <form onSubmit={handleTextSubmit}>
          <label htmlFor="ask-input" className="sr-only">
            Ask a question about the match
          </label>
          <div className="flex items-center gap-1.5 rounded-[var(--kb-radius-md)] border border-[var(--kb-border-strong)] bg-[var(--kb-bg)] px-2.5 py-1.5 transition-colors focus-within:border-[var(--kb-accent)]">
            <input
              id="ask-input"
              type="text"
              maxLength={300}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={placeholder}
              className="min-w-0 flex-1 bg-transparent px-1 py-1 text-base text-[var(--kb-text)] placeholder-[var(--kb-text-muted)] focus:outline-none sm:text-sm"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={startVoice}
              aria-label="Start voice typing"
              title="Voice input"
              className="kb-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--kb-radius-sm)] border border-[var(--kb-border)] text-[var(--kb-text-secondary)] transition-colors hover:border-[var(--kb-border-strong)] hover:bg-[var(--kb-surface-hover)] hover:text-[var(--kb-text)] disabled:opacity-40"
            >
              <IconMic className="h-4 w-4" />
            </button>
            <button
              type="submit"
              disabled={disabled || text.trim().length < 2}
              aria-label="Send question"
              className="kb-focus inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--kb-radius-sm)] bg-[var(--kb-text)] text-[var(--kb-bg)] transition-opacity hover:opacity-90 disabled:opacity-30"
            >
              <IconArrowUp className="h-4 w-4" />
            </button>
          </div>
        </form>
      ) : (
        /* Hairline UI-inspired morphing VoiceBar with dither lattice & live waveform */
        <div
          role="region"
          aria-label="Voice input active"
          tabIndex={0}
          onKeyDown={handleVoiceKeyDown}
          className="kb-enter kb-dither kb-focus relative overflow-hidden rounded-[var(--kb-radius-md)] border bg-[var(--kb-bg)] px-3.5 py-3 transition-all"
          style={{
            borderColor:
              voiceMode === 'listening'
                ? 'rgba(16, 185, 129, 0.45)'
                : 'var(--kb-border-strong)',
          }}
        >
          {/* Live growing transcript */}
          <div className="min-h-[1.75rem] pb-2.5" aria-live="polite">
            {words.length === 0 ? (
              <p className="text-sm text-[var(--kb-text-muted)]">
                {voiceMode === 'listening' ? 'Listening… speak your question' : 'Tap send or try again'}
              </p>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--kb-text)]">
                {words.map((word, idx) => (
                  <span key={`${idx}-${word}`} className="kb-word-in mr-1">
                    {word}
                  </span>
                ))}
              </p>
            )}
          </div>

          {/* Waveform + timer + cancel/send rail */}
          <div className="flex items-center justify-between gap-3 border-t border-[var(--kb-border)] pt-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  voiceMode === 'listening' ? 'animate-pulse' : ''
                }`}
                style={{
                  backgroundColor:
                    voiceMode === 'listening' ? 'var(--kb-accent)' : 'var(--kb-text-muted)',
                }}
                aria-hidden="true"
              />

              {/* 28 hairline audio bars */}
              <div
                className="flex h-6 flex-1 items-center gap-[2.5px] overflow-hidden"
                aria-hidden="true"
              >
                {bars.map((level, idx) => (
                  <span
                    key={idx}
                    className="w-[2px] rounded-full transition-[height] duration-75 ease-out motion-reduce:transition-none"
                    style={{
                      height: `${Math.round(level * 22)}px`,
                      backgroundColor:
                        voiceMode === 'listening'
                          ? 'var(--kb-accent)'
                          : 'var(--kb-border-strong)',
                      opacity: voiceMode === 'listening' ? 0.55 + level * 0.45 : 0.7,
                    }}
                  />
                ))}
              </div>

              <span className="shrink-0 font-mono text-[11px] text-[var(--kb-text-muted)] tabular-nums">
                {formatElapsed(elapsed)}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={cancelVoice}
                aria-label="Cancel voice input"
                title="Cancel (Esc)"
                className="kb-focus inline-flex h-8 w-8 items-center justify-center rounded-[var(--kb-radius-sm)] border border-[var(--kb-border-strong)] bg-[var(--kb-surface)] text-[var(--kb-text-secondary)] transition-colors hover:text-[var(--kb-text)]"
              >
                <IconClose className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={transcript.trim().length < 2 || disabled}
                onClick={sendVoice}
                aria-label="Send voice question"
                title="Send (Enter)"
                className="kb-focus inline-flex h-8 w-8 items-center justify-center rounded-[var(--kb-radius-sm)] bg-[var(--kb-accent)] text-[var(--kb-accent-fg)] transition-opacity hover:opacity-90 disabled:opacity-30"
              >
                <IconArrowUp className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {note && (
        <p className="px-1 font-mono text-[11px] text-[var(--kb-text-muted)]" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
