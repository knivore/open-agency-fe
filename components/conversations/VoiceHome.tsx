import { type ReactNode, type Ref, useRef, useEffect, useState, useSyncExternalStore } from 'react';
import { VoiceConsole, type VoiceRoute } from './VoiceConsole';
import { AudioLines, Ellipsis, History, MessageSquare, Maximize, Minimize } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { VoiceRing, type VoiceMeters } from './VoiceRing';
import styles from './voice.module.css';

const labels = {
  idle: 'Enable voice',
  standby: 'Standby',
  opening: 'Starting',
  listening: 'Listening',
  hearing: 'Listening',
  working: 'Working',
  speaking: 'Speaking',
};
export type VoiceControlPhase = keyof typeof labels;
export type VoiceLink = { label: string; title: string; href: string };

function FullScreenControl() {
  const [full, setFull] = useState(false);
  // Capability is static per document; reading it via useSyncExternalStore keeps SSR output
  // (false) consistent without calling setState synchronously inside an effect.
  const available = useSyncExternalStore(
    () => () => {},
    () => document.fullscreenEnabled,
    () => false
  );
  const [error, setError] = useState(false);
  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (!available) return null;
  return (
    <div className={styles.fullscreen}>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={full ? 'Exit full screen' : 'Full screen'}
        onClick={async () => {
          try {
            setError(false);
            // Fullscreen the root so navigation and portalled menus stay reachable.
            if (full) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
          } catch {
            setError(true);
          }
        }}
      >
        {full ? <Minimize /> : <Maximize />}
      </Button>
      {error && <span role="alert">Full screen unavailable</span>}
    </div>
  );
}

export function VoiceHome({
  agent,
  always,
  meters,
  routes = [],
  approvals = 0,
  onOpenPage,
  links,
  question,
  answer,
  active,
  disabled,
  phase,
  status,
  transcriptPreview,
  textOpen,
  transcriptOpen,
  voiceButtonRef,
  children,
  onToggleVoice,
  onListenNow,
  onToggleText,
  onToggleTranscript,
  onCloseOptions,
}: {
  agent: string;
  always: boolean;
  meters: VoiceMeters;
  links: VoiceLink[];
  routes?: VoiceRoute[];
  approvals?: number;
  onOpenPage?: (route: VoiceRoute) => void;
  question?: string;
  answer?: string;
  active: boolean;
  disabled: boolean;
  phase: VoiceControlPhase;
  status: string;
  transcriptPreview: string | null;
  textOpen: boolean;
  transcriptOpen: boolean;
  voiceButtonRef: Ref<HTMLButtonElement>;
  children: ReactNode;
  onToggleVoice: () => void;
  onListenNow: () => void;
  onToggleText: () => void;
  onToggleTranscript: () => void;
  onCloseOptions?: () => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const voiceAction = active ? 'End live voice' : 'Start live voice';
  const standby = phase === 'standby';
  const inTurn = phase === 'working' || phase === 'hearing';
  const showAnswer = !standby && !inTurn && !transcriptPreview && Boolean(answer);
  const caption =
    transcriptPreview ||
    (standby ? `Say “Hey ${agent}”` : showAnswer ? answer : phase === 'hearing' ? '' : question);
  const showStatus = ![
    'Microphone off',
    'Listening…',
    'Hearing you…',
    'Speaking…',
    'Standby',
  ].includes(status);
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
          <VoiceRing phase={phase} advanced meters={meters} />
          <span className={styles.label}>
            <AudioLines aria-hidden />
            <strong
              title={agent}
              style={{
                fontSize: Math.max(4.2, Math.min(11.6, 72 / Array.from(agent).length)) + 'cqw',
              }}
            >
              {agent}
            </strong>
            <span>{approvals && phase === 'working' ? 'Needs approval' : labels[phase]}</span>
          </span>
        </span>
      </button>
    </div>
  );
  const words = (
    <>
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
          <Button variant="ghost" disabled={disabled} onClick={onListenNow}>
            Listen now
          </Button>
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
        </p>
      )}
      <p role="status" className={showStatus ? styles.hint : 'sr-only'}>
        {status}
      </p>
    </>
  );
  return (
    <section className={styles.stage}>
      <h1 className="sr-only">How can I help?</h1>
      <FullScreenControl />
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
          <Button
            variant="ghost"
            aria-expanded={textOpen}
            onClick={() => {
              if (menu.current) menu.current.open = false;
              onToggleText();
            }}
          >
            <MessageSquare aria-hidden />
            {textOpen ? 'Hide message input' : 'Type a message'}
          </Button>
          <Button
            variant="ghost"
            aria-expanded={transcriptOpen}
            onClick={() => {
              if (menu.current) menu.current.open = false;
              onToggleTranscript();
            }}
          >
            <History aria-hidden />
            {transcriptOpen ? 'Hide transcript' : 'View transcript'}
          </Button>
          {children}
        </div>
      </details>
      <VoiceConsole
        {...{
          agent,
          question,
          answer,
          phase,
          links,
          routes,
          approvals,
          onOpenPage,
          ring,
          transcriptOpen,
        }}
        onTranscript={onToggleTranscript}
      >
        {words}
      </VoiceConsole>
    </section>
  );
}
