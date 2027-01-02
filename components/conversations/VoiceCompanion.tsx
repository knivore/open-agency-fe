import { createPortal } from 'react-dom';
import { useRef, useState, type ReactNode } from 'react';
import {
  Mic,
  MicOff,
  ChevronDown,
  ChevronUp,
  History,
  MessageSquare,
  Move,
  Sparkles,
  X,
} from 'lucide-react';
import { VoiceRing, type VoiceMeters } from './VoiceRing';
import type { VoiceControlPhase } from './VoiceHome';
import styles from './voice.module.css';

export type CompanionControls = {
  workspace?: boolean;
  pinned?: boolean;
  officePhone?: HTMLElement | null;
  enableVoice?: () => void;
  placement?: 'dock' | 'floating' | 'hidden';
  icon?: 'bot' | 'initial' | 'sparkles';
  manualOnly?: boolean;
  expanded: boolean;
  setExpanded: (open: boolean) => void;
  dismiss: () => void;
};
const corners = ['bottom right', 'bottom left', 'top left', 'top right'];
const phaseNames = {
  idle: 'Chat',
  opening: 'Starting',
  standby: 'Standby',
  listening: 'Listening',
  hearing: 'Listening',
  working: 'Working',
  speaking: 'Speaking',
};

export function VoiceCompanion({
  controls,
  agent,
  phase,
  caption,
  active,
  disabled,
  meters,
  context,
  onToggle,
  onListenNow,
  historyOpen,
  onToggleHistory,
  children,
}: {
  controls: CompanionControls;
  agent: string;
  phase: VoiceControlPhase;
  caption?: string;
  active: boolean;
  disabled: boolean;
  meters: VoiceMeters;
  context?: string;
  onToggle: () => void;
  onListenNow: () => void;
  historyOpen: boolean;
  onToggleHistory: () => void;
  children: ReactNode;
}) {
  const [position, setPosition] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { expanded, setExpanded, dismiss } = controls;
  // Keep the controller alive for unsent drafts even when its launcher is hidden.
  if (controls.placement === 'hidden' && !expanded && !active) return null;
  const voiceLabel = active ? 'Turn voice off' : 'Start voice';
  const toggleVoice = () => {
    // Both mic buttons unmount on toggle. Keep keyboard focus on the launcher.
    trigger.current?.focus({ preventScroll: true });
    onToggle();
  };
  const close = () => {
    setExpanded(false);
    window.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  };
  // Use the desk mic while it is in view. Keep the pinned launcher for
  // loading, off-camera phones, open chats and access to active calls.
  if (controls.officePhone && !expanded && !active) {
    return createPortal(
      <button
        type="button"
        ref={trigger}
        aria-label={voiceLabel}
        title={voiceLabel}
        disabled={disabled}
        onClick={onToggle}
      >
        <Mic aria-hidden />
      </button>,
      controls.officePhone
    );
  }
  return (
    <aside
      className={styles.workspace + ' ' + styles.companion}
      data-pinned={controls.pinned || undefined}
      data-corner={corners[position]}
      data-shortcuts={!controls.workspace || undefined}
      data-workspace={controls.workspace || undefined}
      data-voice-companion=""
      data-placement={controls.placement}
      aria-label={agent + ' assistant'}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded && !event.defaultPrevented) {
          if (historyOpen) onToggleHistory();
          else close();
        }
      }}
    >
      {expanded && (
        <div className={styles.panel} role="region" aria-label="Assistant chat">
          <div className={styles.panelHeader}>
            <strong>{agent}</strong>
            {active && (
              <button type="button" aria-label={voiceLabel} title={voiceLabel} onClick={toggleVoice}>
                <MicOff size={17} aria-hidden />
              </button>
            )}
            <button
              type="button"
              aria-pressed={historyOpen}
              aria-label={historyOpen ? 'Back to chat' : 'Conversation history'}
              title={historyOpen ? 'Back to chat' : 'Conversation history'}
              onClick={onToggleHistory}
            >
              {historyOpen ? <MessageSquare size={17} /> : <History size={17} />}
            </button>
            <button
              type="button"
              aria-label="Move assistant"
              title="Move to another corner"
              onClick={() => setPosition((position + 1) % 4)}
            >
              <Move size={17} />
            </button>
            <button type="button" aria-label="Collapse assistant" onClick={close}>
              <X size={19} />
            </button>
          </div>
          {context && !historyOpen && <p className={styles.context}>{context}</p>}
          {children}
          {active && phase === 'standby' && (
            <div className={styles.controls}>
              <button type="button" disabled={disabled} onClick={onListenNow}>
                Listen now
              </button>
            </div>
          )}
        </div>
      )}
      <div className={styles.launcher}>
        {(!active || !expanded) && (
          <button
            type="button"
            className={styles.microphone}
            aria-label={active ? 'Stop microphone' : voiceLabel}
            title={active ? 'Stop microphone' : voiceLabel}
            disabled={!active && disabled}
            onClick={toggleVoice}
          >
            {active ? <MicOff size={20} aria-hidden /> : <Mic size={20} aria-hidden />}
          </button>
        )}
        <button
          type="button"
          ref={trigger}
          className={styles.mini}
          aria-expanded={expanded}
          aria-label={(expanded ? 'Collapse ' : 'Expand ') + agent + ' conversation'}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            drag.current = { x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onPointerUp={(event) => {
            if (
              !drag.current ||
              Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) < 10
            )
              return;
            drag.current = null;
            setPosition(
              event.clientY < window.innerHeight / 2
                ? event.clientX < window.innerWidth / 2
                  ? 2
                  : 3
                : event.clientX < window.innerWidth / 2
                  ? 1
                  : 0
            );
          }}
          onClick={(event) => {
            if (!event.detail || drag.current) setExpanded(!expanded);
            drag.current = null;
          }}
        >
          <span className={styles.miniRing}>
            {phase === 'idle' && controls.icon === 'initial' ? (
              <strong>{Array.from(agent)[0]?.toUpperCase()}</strong>
            ) : phase === 'idle' && controls.icon === 'sparkles' ? (
              <Sparkles size={23} />
            ) : phase === 'idle' ? (
              <MessageSquare size={22} />
            ) : (
              <VoiceRing phase={phase} advanced={false} meters={meters} />
            )}
          </span>
          <span className={styles.miniText}>
            <strong>{agent}</strong>
            <span role="status">{phaseNames[phase]}</span>
            {caption && !expanded && <span className={styles.snippet}>{caption}</span>}
          </span>
          {expanded ? <ChevronDown size={18} aria-hidden /> : <ChevronUp size={18} aria-hidden />}
        </button>
        {!active && !expanded && !controls.pinned && (
          <button
            type="button"
            className={styles.dismiss}
            aria-label="Dismiss assistant"
            title="Dismiss assistant"
            onClick={dismiss}
          >
            <X size={16} />
          </button>
        )}
      </div>
    </aside>
  );
}
