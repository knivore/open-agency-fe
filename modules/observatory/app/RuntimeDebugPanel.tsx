import type { ReactNode } from 'react';
import RuntimeStateSummary from '@/modules/observatory/components/RuntimeStateSummary';
import RuntimeReplayControls from '@/modules/observatory/components/RuntimeReplayControls';
import RuntimeSourceManager from '@/modules/observatory/components/RuntimeSourceManager';
import RuntimeRawEventPanel from '@/modules/observatory/components/RuntimeRawEventPanel';
import { observatorySampleExternalRuntimeEvents } from '@/modules/observatory/runtime/sampleEvents';
import RuntimeActivityFeed from '@/modules/observatory/components/RuntimeActivityFeed';
import type { useRuntimeEvents } from './useRuntimeEvents';
import styles from './ObservatoryRuntimeSurface.module.css';

export function RuntimeDebugPanel({
  events,
  compact,
  readOnly,
  open,
  onToggle,
}: {
  events: ReturnType<typeof useRuntimeEvents>;
  compact: boolean;
  readOnly: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const {
    state,
    paused,
    setPaused,
    levelFilter,
    setLevelFilter,
    bridgeIssues,
    rawEventIssues,
    acceptedEventCount,
    replayEvents,
    replayCursor,
    sourceStatuses,
    pushNextSampleEvent,
    pushRawEvent,
    applyReplayCursor,
    replayLatest,
    clearActivity,
  } = events;
  return (
    <>
      <section className={styles.debugGate} aria-label="Observatory debug panels">
        <div>
          <h3 className={styles.debugTitle}>Runtime tools</h3>
          <p className={styles.debugDescription}>
            Keep the page lean by showing feeds, replay, raw events, and source details only when
            debugging.
          </p>
        </div>
        <button
          aria-expanded={open}
          className={`${styles.button} ${open ? '' : styles.buttonSecondary}`}
          onClick={onToggle}
          type="button"
        >
          {open ? 'Hide debug' : 'Show debug'}
        </button>
      </section>
      {open ? (
        <div className={styles.debugStack}>
          <DebugAccordion title="Runtime state" defaultOpen>
            <RuntimeStateSummary state={state} />
          </DebugAccordion>
          {compact || readOnly ? null : (
            <DebugAccordion title="Replay timeline">
              <RuntimeReplayControls
                cursor={replayCursor}
                disabled={paused}
                events={replayEvents}
                onCursorChange={applyReplayCursor}
                onReplayLatest={replayLatest}
              />
            </DebugAccordion>
          )}
          <DebugAccordion title="Source manager">
            <RuntimeSourceManager
              acceptedEventCount={acceptedEventCount}
              disabled={paused || readOnly}
              issues={bridgeIssues}
              onPushSampleEvent={pushNextSampleEvent}
              sourceStatuses={sourceStatuses}
            />
          </DebugAccordion>
          {readOnly ? null : (
            <DebugAccordion title="Raw event injection">
              <RuntimeRawEventPanel
                disabled={paused}
                issues={rawEventIssues}
                onPushRawEvent={pushRawEvent}
                sampleEvent={observatorySampleExternalRuntimeEvents[0]}
              />
            </DebugAccordion>
          )}
          <DebugAccordion title="Activity feed">
            <RuntimeActivityFeed
              levelFilter={levelFilter}
              onClear={clearActivity}
              onLevelFilterChange={setLevelFilter}
              onPausedChange={setPaused}
              paused={paused}
              readOnly={readOnly}
              state={state}
            />
          </DebugAccordion>
        </div>
      ) : null}
    </>
  );
}

function DebugAccordion({
  children,
  defaultOpen = false,
  title,
}: {
  children: ReactNode;
  defaultOpen?: boolean;
  title: string;
}) {
  return (
    <details className={styles.debugAccordion} open={defaultOpen}>
      <summary className={styles.debugSummary}>{title}</summary>
      <div className={styles.debugContent}>{children}</div>
    </details>
  );
}
