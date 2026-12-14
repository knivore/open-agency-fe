import { type ReactNode, type Ref, useRef } from 'react';
import { VoiceConsole, type VoiceRoute } from './VoiceConsole';
import { Ellipsis } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import type { InterfaceMode } from '@/lib/userPreferences';
import { VoiceRing, type VoiceMeters } from './VoiceRing';
import styles from './voice.module.css';

const labels = {
  idle: 'Enable voice',
  standby: 'Standby',
  opening: 'Starting',
  listening: 'Listening',
  hearing: 'Hearing you',
  working: 'Thinking',
  speaking: 'Speaking',
};
export type VoiceControlPhase = keyof typeof labels;
export type VoiceLink = { label: string; title: string; href: string };

export function VoiceHome({
  mode,
  agent,
  always,
  meters,
  routes = [],
  model,
  approvals = 0,
  preview,
  links,
  question,
  answer,
  active,
  disabled,
  phase,
  status,
  transcriptPreview,
  textOpen,
  hasTranscript,
  transcriptOpen,
  voiceButtonRef,
  children,
  onToggleVoice,
  onListenNow,
  onToggleText,
  onToggleTranscript,
  onCloseOptions,
}: {
  mode: InterfaceMode;
  agent: string;
  always: boolean;
  meters: VoiceMeters;
  links: VoiceLink[];
  routes?: VoiceRoute[];
  approvals?: number;
  model?: string | null;
  preview?: VoiceRoute;
  question?: string;
  answer?: string;
  active: boolean;
  disabled: boolean;
  phase: VoiceControlPhase;
  status: string;
  transcriptPreview: string | null;
  textOpen: boolean;
  hasTranscript: boolean;
  transcriptOpen: boolean;
  voiceButtonRef: Ref<HTMLButtonElement>;
  children: ReactNode;
  onToggleVoice: () => void;
  onListenNow: () => void;
  onToggleText: () => void;
  onToggleTranscript: () => void;
  onCloseOptions?: () => void;
}) {
  const advanced = mode === 'advanced';
  const menu = useRef<HTMLDetailsElement>(null);
  const voiceAction = active ? 'End live voice' : 'Start live voice';
  const standby = phase === 'standby';
  const inTurn = phase === 'working' || phase === 'hearing';
  const showAnswer = !standby && !inTurn && !transcriptPreview && Boolean(answer);
  const caption =
    transcriptPreview ||
    (standby ? `Say “Hey ${agent}”` : showAnswer ? answer : phase === 'hearing' ? '' : question);
  const showStatus = !['Microphone off', 'Listening…', 'Hearing you…', 'Speaking…', 'Standby'].includes(
    status
  );
  const ring = (
    <div className={styles.orbit}>
      <button
        type="button"
        ref={voiceButtonRef}
        className={styles.ring}
        onClick={onToggleVoice}
        disabled={disabled}
        aria-label={voiceAction}
        title={voiceAction}
        aria-pressed={active}
      >
        <span data-voice-phase={phase}>
          <VoiceRing phase={phase} advanced={advanced} meters={meters} />
          <span className={styles.label}>
            {standby ? (mode === 'basic' ? agent : 'Standby') : labels[phase]}
          </span>
        </span>
      </button>
    </div>
  );
  const words = (
    <>
      {mode === 'intermediate' && showAnswer && question && (
        <p className={styles.question}>{question}</p>
      )}
      {caption && (
        <p
          className={styles.caption}
          aria-label={transcriptPreview ? 'Live transcript preview' : undefined}
        >
          {caption}
        </p>
      )}
      {standby && (
        <div className={styles.standbyControls}>
          <p>Then ask your question.</p>
          <Button variant="ghost" disabled={disabled} onClick={onListenNow}>Listen now</Button>
        </div>
      )}
      {phase === 'listening' && !showAnswer && !transcriptPreview && (
        <p className={styles.hint}>Speak now, then pause to send.</p>
      )}
      {phase === 'idle' && !disabled && (
        <p className={styles.hint}>
          {always
            ? 'Always listen is on. Nearby speech can become a request.'
            : `Say “Hey\u00a0${agent}” after setup. Standby audio stays on this device.`}
          {mode !== 'basic' && ' Voice stays active across pages in this tab.'}
        </p>
      )}
      <p role="status" className={showStatus ? styles.hint : 'sr-only'}>
        {status}
      </p>
    </>
  );
  return (
    <section className={styles.stage} data-mode={mode}>
      <h1 className="sr-only">How can I help?</h1>
      <details
        className={styles.options}
        ref={menu}
        onToggle={(event) => {
          if (!event.currentTarget.open) onCloseOptions?.();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menu.current) {
            menu.current.open = false;
            menu.current.querySelector('summary')?.focus();
          }
        }}
      >
        <summary aria-label="Voice options">
          <Ellipsis aria-hidden="true" />
        </summary>
        <div>
          {mode === 'basic' && (
            <Button
              variant="ghost"
              aria-expanded={textOpen}
              onClick={() => {
                if (menu.current) menu.current.open = false;
                onToggleText();
              }}
            >
              {textOpen ? 'Hide message input' : 'Type a message'}
            </Button>
          )}
          {hasTranscript || mode !== 'basic' ? (
            <Button
              variant="ghost"
              aria-expanded={transcriptOpen}
              onClick={() => {
                if (menu.current) menu.current.open = false;
                onToggleTranscript();
              }}
            >
              {transcriptOpen ? 'Hide transcript' : 'View transcript'}
            </Button>
          ) : null}
          {children}
        </div>
      </details>
      {mode === 'basic' ? (
        <>
          {ring}
          {words}
        </>
      ) : (
        <VoiceConsole
          {...{
            advanced,
            agent,
            model,
            active,
            always,
            phase,
            links,
            routes,
            approvals,
            preview,
            ring,
            transcriptOpen,
          }}
          onTranscript={onToggleTranscript}
        >
          {words}
        </VoiceConsole>
      )}
    </section>
  );
}
