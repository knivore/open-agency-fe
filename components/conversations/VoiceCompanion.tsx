import { useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Move, Sparkles, X } from 'lucide-react';
import { VoiceRing, type VoiceMeters } from './VoiceRing';
import type { VoiceControlPhase } from './VoiceHome';
import styles from './voice.module.css';

export type CompanionControls = {
  workspace?: boolean;
  placement?: 'dock' | 'floating' | 'hidden';
  icon?: 'bot' | 'initial' | 'sparkles';
  manualOnly?: boolean;
  onVoiceRequest?: () => void;
  expanded: boolean;
  setExpanded: (open: boolean) => void;
  dismiss: () => void;
};
const corners = ['bottom right', 'bottom left', 'top left', 'top right'];
const phaseNames = {
  idle: 'Voice off',
  opening: 'Starting',
  standby: 'Standby',
  listening: 'Listening',
  hearing: 'Hearing you',
  working: 'Thinking',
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
  children: ReactNode;
  intermediate: boolean;
}) {
  const [position, setPosition] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { expanded, setExpanded, dismiss } = controls;
  const close = () => {
    setExpanded(false);
    trigger.current?.focus();
  };
  return (
    <aside
      className={styles.workspace + ' ' + styles.companion}
      data-corner={corners[position]}
      data-shortcuts={(intermediate && !controls.workspace) || undefined}
      data-workspace={controls.workspace || undefined}
      data-voice-companion=""
      data-placement={controls.placement}
      aria-label={agent + ' voice assistant'}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) close();
      }}
    >
      {expanded && (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <Link href="/assistant">
              Full assistant <ArrowUpRight size={15} />
            </Link>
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
          {context && <p className={styles.context}>{context}</p>}
          {children}
          <div className={styles.controls}>
            {phase === 'standby' && <button type="button" disabled={disabled} onClick={onListenNow}>
              Listen now
            </button>}
            <button type="button" disabled={disabled} onClick={onToggle}>
              {active ? 'Turn voice off' : 'Enable voice'}
            </button>
            {!active && (
              <button type="button" onClick={dismiss}>
                Dismiss
              </button>
            )}
          </div>
        </div>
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
          ) : (
            <VoiceRing phase={phase} advanced={false} meters={meters} />
          )}
        </span>
        <span className={styles.miniText}>
          <strong>{agent}</strong>
          {(!controls.workspace || phase !== 'idle' || expanded) && (
            <span role="status">{phaseNames[phase]}</span>
          )}
          {caption && !expanded && <span className={styles.snippet}>{caption}</span>}
        </span>
      </button>
    </aside>
  );
}
