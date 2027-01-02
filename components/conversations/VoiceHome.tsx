import {
  type ReactNode,
  type Ref,
  useRef,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { VoiceConsole, type VoicePanel, type VoiceRoute } from './VoiceConsole';
import {
  AudioLines,
  Ellipsis,
  History,
  Activity,
  Layers,
  MicOff,
  MessageSquare,
  Maximize,
  Minimize,
} from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { VoiceRing, type VoiceMeters } from './VoiceRing';
import type { VoiceSpeaker } from './voiceSpeaker';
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
  speaker,
  always,
  panel,
  setPanel,
  followupSeconds,
  interrupt,
  meters,
  routes = [],
  approvals = 0,
  onOpenPage,
  links,
  question,
  result,
  turnId,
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
  speaker?: VoiceSpeaker;
  always: boolean;
  panel?: VoicePanel;
  setPanel: (panel?: VoicePanel) => void;
  followupSeconds: number;
  interrupt: boolean;
  meters: VoiceMeters;
  links: VoiceLink[];
  routes?: VoiceRoute[];
  approvals?: number;
  onOpenPage?: (route: VoiceRoute) => void;
  question?: string;
  result?: string;
  turnId?: string;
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
  // Keep the previous exchange in Transcript, but don't present it as the answer
  // to a new wake. A live preview always belongs to the current utterance.
  const [previousTurn, setPreviousTurn] = useState(turnId);
  if ((standby || !active) && previousTurn !== turnId) setPreviousTurn(turnId);
  const freshWake =
    (phase === 'opening' || phase === 'listening') && previousTurn === turnId;
  const inTurn = phase === 'working' || phase === 'hearing';
  const showAnswer =
    !freshWake && !standby && !inTurn && !transcriptPreview && Boolean(answer);
  // When inspecting agents, keep the last exchange in Transcript. Live
  // speech and wake guidance still belong on the microphone screen.
  const reviewing =
    (panel === 'activity' || typeof panel === 'object') &&
    (phase === 'idle' || phase === 'listening');
  const caption =
    transcriptPreview ||
    (reviewing
      ? ''
      : standby
        ? `Say “Hey ${agent}”`
        : showAnswer
          ? answer
          : phase === 'hearing' || freshWake
            ? ''
            : question);
  const showStatus = ![
    'Microphone off',
    'Listening…',
    'Hearing you…',
    'Speaking…',
    'Standby',
  ].includes(status);
  const ring = (name = agent, inOrbit = false) => {
    const lead = phase === 'speaking' && !inOrbit ? name : agent;
    const center = inOrbit ? 'standby' : phase;
    return (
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
          <span data-voice-phase={center}>
            <VoiceRing
              phase={inOrbit ? 'idle' : center}
              advanced
              meters={meters}
            />
            <span className={styles.label}>
              <AudioLines aria-hidden />
              <strong
                title={lead}
                style={{
                  fontSize:
                    Math.max(
                      4.2,
                      Math.min(11.6, 72 / Array.from(lead).length)
                    ) + 'cqw',
                }}
              >
                {lead}
              </strong>
              <span>
                {approvals && phase === 'working'
                  ? 'Needs approval'
                  : labels[center]}
              </span>
            </span>
          </span>
        </button>
      </div>
    );
  };
  const tell = (next?: VoicePanel) => {
    if (menu.current) menu.current.open = false;
    setPanel(next);
  };
  const words = (name = agent) => (
    <>
      {caption && !standby && (
        <span className={styles.speaker}>{showAnswer ? name : 'You'}</span>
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
          <p>Standby audio stays on this device.</p>
          <Button variant="ghost" disabled={disabled} onClick={onListenNow}>
            Listen now
          </Button>
        </div>
      )}
      {phase === 'listening' && !showAnswer && !transcriptPreview && (
        <p className={styles.hint}>Speak now, then pause to send.</p>
      )}
      {phase === 'speaking' && active && interrupt && (
        <p className={styles.hint}>You can interrupt me.</p>
      )}
      {phase === 'listening' && showAnswer && !always && (
        <p className={styles.hint}>
          Ask a follow-up. After {followupSeconds} seconds of silence, say “Hey{' '}
          {agent}” again.
        </p>
      )}
      {active && always && (
        <p className={styles.hint}>
          Always listening · Nearby speech can become a request.
        </p>
      )}
      {phase === 'idle' && !disabled && !reviewing && (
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
          {routes.some((route) =>
            ['/runs', '/workflows'].includes(route.path)
          ) && (
            <Button variant="ghost" onClick={() => tell('activity')}>
              <Activity aria-hidden />
              Activity and teams
            </Button>
          )}
          {routes.some((route) => route.path === '/workflows') && (
            <Button variant="ghost" onClick={() => tell('workflows')}>
              <Layers aria-hidden />
              Workflows
            </Button>
          )}
          {children}
        </div>
      </details>
      <VoiceConsole
        {...{ panel, phase, routes, approvals, onOpenPage, ring, meters }}
        speaker={showAnswer || phase === 'speaking' ? speaker : undefined}
        answer={result ?? answer}
        onInspect={tell}
        onStop={active ? onToggleVoice : undefined}
        links={freshWake || standby ? [] : links}
        onClosePanel={() => setPanel()}
        actions={
          <div className={styles.actions}>
            <Button
              variant="ghost"
              aria-expanded={transcriptOpen}
              onClick={onToggleTranscript}
            >
              <History aria-hidden />
              {transcriptOpen ? 'Close transcript' : 'Transcript'}
            </Button>
            {active && (
              <Button
                variant="ghost"
                className={styles.off}
                onClick={onToggleVoice}
              >
                <MicOff aria-hidden />
                Turn voice off
              </Button>
            )}
          </div>
        }
      >
        {words}
      </VoiceConsole>
    </section>
  );
}
