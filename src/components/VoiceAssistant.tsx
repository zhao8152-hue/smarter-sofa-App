import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Mic, MicOff, CircleHelp, Check, Square } from 'lucide-react';
import { createPortal } from 'react-dom';
import { planVoice, type VoiceStep } from '../lib/voiceTiming';
import VoiceLight from './VoiceLight';
import { t } from '../i18n';
import { executeVoice, sampleList } from '../lib/voice';
import type { ModelConfig } from '../types';
import type { TabProps } from './UI';

// The microphone is simulated. No recording, permission prompt or network call.
export default function VoiceAssistant({
  state,
  setState,
  config,
  stage,
  notify,
}: TabProps & { config: ModelConfig; stage: React.RefObject<HTMLElement | null> }) {
  const { language: l, locked, connected } = state;
  const [steps, setSteps] = useState<VoiceStep[]>([]);
  const phase = steps[0]?.phase ?? 'idle';
  const failed = phase === 'silence' || phase === 'unclear';
  const active = phase !== 'idle' && phase !== 'done' && !failed;
  const caption =
    phase === 'heard'
      ? null
      : phase === 'prompt'
        ? 'voicePrompt'
        : phase === 'recognizing'
          ? 'recognizing'
          : phase === 'processing'
            ? 'stillRecognizing'
            : 'listeningDemo';
  const pace =
    phase === 'waiting' || phase === 'prompt'
      ? 0.5
      : phase === 'recognizing' || phase === 'processing'
        ? 0.78
        : 1;
  const [reply, setReply] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  const samples = sampleList(config);
  const text = t(l, samples[state.voiceStep % samples.length]);
  const blocked = locked || !connected;
  const latest = useRef({ state, config });
  useLayoutEffect(() => {
    latest.current = { state, config };
  }, [state, config]);

  useEffect(() => {
    if (phase === 'idle') return;
    if (blocked) {
      setSteps([]);
      return;
    }
    const timer = window.setTimeout(() => {
      // The success path alone contains a 'heard' step. An error simply
      // dismisses the notice, leaving the seat and voiceStep untouched.
      if (phase === 'heard') {
        const { state, config } = latest.current;
        if (state.locked || !state.connected || document.hidden) {
          setSteps([]);
          return;
        }
        const result = executeVoice(state, config, text);
        setState((prev) => {
          if (prev.locked || !prev.connected || prev.activeTab !== 'home') return prev;
          const next = prev === state ? result.state : executeVoice(prev, config, text).state;
          return { ...next, voiceStep: (prev.voiceStep + 1) % samples.length };
        });
        setReply(result.reply);
      }
      setSteps(steps.slice(1));
    }, steps[0].ms);
    // Manual adjustments, tab changes and closing the demo take priority.
    function cancel(e: Event) {
      if (!button.current?.contains(e.target as Node)) setSteps([]);
    }
    function key(e: KeyboardEvent) {
      if (
        e.key === 'Enter' ||
        e.key === ' ' ||
        e.key.startsWith('Arrow') ||
        e.key === 'Home' ||
        e.key === 'End'
      )
        cancel(e);
      if (e.key === 'Escape') setSteps([]);
    }
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('keydown', key, true);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('visibilitychange', cancel);
    };
  }, [phase, steps, blocked, text, setState]);

  const label = active ? t(l, 'cancel') : t(l, 'voice');
  return (
    <>
      <button
        type="button"
        ref={button}
        className="voice-trigger"
        aria-label={label}
        title={active ? label : t(l, 'voiceDemo')}
        data-active={active}
        onClick={() => {
          if (blocked) {
            notify(t(l, 'blockedVoice'));
            return;
          }
          setSteps(active ? [] : planVoice());
        }}
      >
        {active ? <Square size={15} fill="currentColor" /> : <Mic size={21} />}
      </button>
      {phase !== 'idle' &&
        stage.current &&
        createPortal(
          <div
            className="voice-feedback"
            data-phase={phase}
            data-active={active}
            style={{ '--voice-time': steps[0].ms + 'ms' } as React.CSSProperties}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <div className="voice-border" aria-hidden />
            {active && <VoiceLight pace={pace} />}
            {!active ? (
              <div className="voice-confirm">
                <span aria-hidden>
                  {phase === 'silence' ? (
                    <MicOff size={17} />
                  ) : phase === 'unclear' ? (
                    <CircleHelp size={18} />
                  ) : (
                    <Check size={17} strokeWidth={2.8} />
                  )}
                </span>
                <b>{failed ? t(l, phase === 'silence' ? 'noSpeech' : 'notClear') : reply}</b>
              </div>
            ) : (
              <div key={caption ?? phase} className="voice-caption">
                <div className="voice-sub">
                  <span aria-hidden />
                  {t(l, phase === 'heard' ? 'heard' : 'voiceDemo')}
                </div>
                <strong>{caption ? t(l, caption) : text}</strong>
              </div>
            )}
          </div>,
          stage.current,
        )}
    </>
  );
}
