import { useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  AudioLines,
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
  intermediate,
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
  intermediate: boolean;
}) {
  const [position, setPosition] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { expanded, setExpanded, dismiss } = controls;
  const close = () => {
    setExpanded(false);
    // The idle launcher is hidden while the chat is expanded.
    window.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  };
  return (
    <aside
      className={styles.workspace + ' ' + styles.companion}
      data-corner={corners[position]}
      data-shortcuts={(intermediate && !controls.workspace) || undefined}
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
            <Link href="/assistant" aria-label="Open Voice" title="Open Voice">
              <AudioLines size={17} />
            </Link>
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
          {active && (
            <div className={styles.controls}>
              {phase === 'standby' && (
                <button type="button" disabled={disabled} onClick={onListenNow}>
                  Listen now
                </button>
              )}
              <button type="button" disabled={disabled} onClick={onToggle}>
                Turn voice off
              </button>
            </div>
          )}
        </div>
      )}
      <div className={styles.launcher} hidden={expanded && !active}>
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
        {!active && (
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
