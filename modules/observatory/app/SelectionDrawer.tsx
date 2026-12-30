import { useEffect, useMemo, useState } from 'react';
import type { ObservatoryCanvasSelection } from '@/modules/observatory/engine/selection';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';
import {
  type ObservatoryInspectionLogEntry,
  type ObservatoryInspectionLogResult,
  type ObservatoryInspectionLogSource,
  type ObservatoryRuntimeLogAdapter,
} from '@/modules/observatory/runtime/inspectionLogs';
import styles from './ObservatoryRuntimeSurface.module.css';

export function SelectionDrawer({
  layout,
  logAdapter,
  onClose,
  selection,
}: {
  layout: ObservatoryLayoutDocument;
  logAdapter: ObservatoryRuntimeLogAdapter;
  onClose: () => void;
  selection: ObservatoryCanvasSelection;
}) {
  const map = layout.world.maps[0];
  const agent =
    selection.kind === 'agent'
      ? map?.agents.find((candidate) => candidate.id === selection.id)
      : undefined;
  const object =
    selection.kind === 'object'
      ? map?.objects.find((candidate) => candidate.id === selection.id)
      : undefined;
  const room =
    selection.kind === 'room'
      ? map?.rooms.find((candidate) => candidate.id === selection.id)
      : undefined;
  const roomAgents = room
    ? (map?.agents.filter((candidate) => candidate.roomId === room.id) ?? [])
    : [];
  const inspectionQuery = useMemo(() => {
    if (agent) {
      return {
        kind: 'agent' as const,
        query: {
          agentId: agent.id,
          limit: 300,
          runId: agent.runtime?.runId,
          workflowId: agent.runtime?.workflowId,
        },
      };
    }

    if (object) {
      return {
        kind: 'object' as const,
        query: {
          limit: 300,
          objectId: object.id,
          runId: object.runtime?.runId,
          workflowId: object.runtime?.workflowId,
        },
      };
    }

    if (room) {
      return {
        kind: 'room' as const,
        query: {
          limit: 300,
          roomId: room.id,
          runId: room.runtime?.runId,
          workflowId: room.runtime?.workflowId,
        },
      };
    }

    return { kind: 'none' as const, query: {} };
  }, [agent, object, room]);
  const inspectionLogsKey = JSON.stringify(inspectionQuery);
  const defaultInspectionLogs: ObservatoryInspectionLogResult = {
    entries: [],
    query: inspectionQuery.query,
    status: inspectionQuery.kind === 'none' ? 'empty' : 'loading',
  };
  const [inspectionLogsState, setInspectionLogsState] = useState({
    key: inspectionLogsKey,
    result: defaultInspectionLogs,
  });
  const inspectionLogs =
    inspectionLogsState.key === inspectionLogsKey
      ? inspectionLogsState.result
      : defaultInspectionLogs;
  useEffect(() => {
    let cancelled = false;

    async function loadLogs() {
      try {
        const result =
          inspectionQuery.kind === 'agent'
            ? await logAdapter.getAgentLogs(inspectionQuery.query)
            : inspectionQuery.kind === 'object'
              ? await logAdapter.getObjectLogs(inspectionQuery.query)
              : inspectionQuery.kind === 'room'
                ? await logAdapter.getRoomLogs(inspectionQuery.query)
                : { entries: [], query: inspectionQuery.query, status: 'empty' as const };

        if (!cancelled) {
          setInspectionLogsState({ key: inspectionLogsKey, result });
        }
      } catch (caughtError) {
        if (!cancelled) {
          setInspectionLogsState({
            key: inspectionLogsKey,
            result: {
              entries: [],
              error:
                caughtError instanceof Error
                  ? caughtError.message
                  : 'Unable to load inspection logs.',
              query: inspectionQuery.query,
              status: 'error',
            },
          });
        }
      }
    }

    void loadLogs();

    return () => {
      cancelled = true;
    };
  }, [inspectionLogsKey, inspectionQuery, logAdapter]);

  const title =
    agent?.name ??
    (object ? formatRuntimeEntityTitle(object.id) : null) ??
    room?.name ??
    selection.label;

  return (
    <div className={styles.selectionDrawerBackdrop} onClick={onClose} role="presentation">
      <aside
        className={styles.selectionDrawer}
        aria-label="Observatory selection inspector"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div className={styles.drawerHeader}>
          <div>
            <p className={styles.drawerEyebrow}>{selection.kind} inspector</p>
            <h3 className={styles.drawerTitle}>{title}</h3>
          </div>
          <button
            className={`${styles.button} ${styles.buttonSecondary}`}
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </div>
        <div className={styles.selectionDrawerBody}>
          {agent ? (
            <>
              <SelectionField label="Role" value={resolveAgentRoleLabel(agent)} />
              <SelectionField label="Status" value={agent.status} />
              <InspectionLogSection
                result={filterInspectionLogsBySource(inspectionLogs, 'runtime-event')}
                title="Execution events"
              />
              <InspectionLogSection
                result={filterInspectionLogsBySource(inspectionLogs, 'runtime-log')}
                title="Whole agent logs"
              />
            </>
          ) : null}
          {object ? (
            <>
              <InspectionLogSection
                result={filterInspectionLogsBySource(inspectionLogs, 'runtime-event')}
                title="Object events"
              />
              <InspectionLogSection
                result={filterInspectionLogsBySource(inspectionLogs, 'runtime-log')}
                title="Object logs"
              />
            </>
          ) : null}
          {room ? (
            <>
              <SelectionField label="Kind" value={room.kind} />
              <SelectionField label="Origin" value={`${room.bounds.x}, ${room.bounds.y}`} />
              <SelectionField label="Size" value={`${room.bounds.width}x${room.bounds.height}`} />
              <SelectionField
                label="Floor"
                value={room.floorAssetId ?? map?.defaultFloorAssetId ?? 'default'}
              />
              <SelectionField label="Wall" value={room.wallAssetId ?? 'none'} />

              <InspectionLogSection
                result={filterInspectionLogsBySource(inspectionLogs, 'runtime-event')}
                title="Workflow events"
              />
              <InspectionLogSection
                result={filterInspectionLogsBySource(inspectionLogs, 'runtime-log')}
                title="Room workflow logs"
              />
              <SelectionField
                label="Agents"
                value={
                  roomAgents.length > 0
                    ? roomAgents
                        .map(
                          (candidate) =>
                            `${candidate.name} (${candidate.runtime?.behavior ?? candidate.status})`
                        )
                        .join(', ')
                    : 'none'
                }
              />
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function resolveAgentRoleLabel(
  agent: ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]
) {
  return agent.runtime?.role || 'unassigned';
}

function formatRuntimeEntityTitle(value: string) {
  const sanitized = value
    .replace(/^(agent|object|room):/i, '')
    .replace(/^level-\d+-/i, '')
    .replace(/[-_:]+/g, ' ')
    .trim();

  return sanitized.replace(/\b\w/g, (char) => char.toUpperCase()) || 'Selection';
}

function InspectionLogSection({
  result,
  title,
}: {
  result: ObservatoryInspectionLogResult;
  title: string;
}) {
  const entries = sortInspectionLogsNewestFirst(result.entries);

  return (
    <details className={styles.runtimePreview} open={entries.length > 0}>
      <summary className={styles.runtimePreviewSummary}>
        <span className={styles.runtimePreviewSummaryText}>
          <span>{title}</span>
          <small>{entries.length > 0 ? 'Recent run story' : 'No activity captured'}</small>
        </span>
        <strong>{entries.length}</strong>
      </summary>
      {entries.length > 0 ? (
        <div className={styles.runtimePreviewList} role="list">
          <div className={styles.inspectionLogHeader} aria-hidden="true">
            <span>Time</span>
            <span>Message</span>
            <span>Who</span>
          </div>
          {entries.map((entry) => (
            <InspectionLogRow entry={entry} key={entry.id} />
          ))}
        </div>
      ) : (
        <p className={styles.runtimePreviewEmpty}>
          {result.status === 'loading'
            ? `Loading ${title.toLowerCase()}...`
            : result.status === 'error'
              ? (result.error ?? `Unable to load ${title.toLowerCase()}.`)
              : `No real ${title.toLowerCase()} available for this selection yet.`}
        </p>
      )}
    </details>
  );
}

function InspectionLogRow({ entry }: { entry: ObservatoryInspectionLogEntry }) {
  const display = formatInspectionLogDisplay(entry);

  return (
    <div
      className={`${styles.inspectionLogEntry} ${styles[`inspectionLogEntry${capitalizeLogLevel(entry.level)}`]}`}
      role="listitem"
    >
      <time className={styles.inspectionLogTimeCell} dateTime={entry.timestamp}>
        {display.time}
      </time>
      <p className={styles.inspectionLogMessage}>{display.message}</p>
      <span className={styles.inspectionLogWho}>{display.who}</span>
    </div>
  );
}

function filterInspectionLogsBySource(
  result: ObservatoryInspectionLogResult,
  source: ObservatoryInspectionLogSource
): ObservatoryInspectionLogResult {
  const entries = result.entries.filter((entry) => entry.source === source);

  return {
    ...result,
    entries,
    status:
      entries.length > 0
        ? 'ready'
        : result.status === 'error' || result.status === 'loading'
          ? result.status
          : 'empty',
  };
}

function sortInspectionLogsNewestFirst(entries: ObservatoryInspectionLogEntry[]) {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((left, right) => {
      const leftTime = left.entry.timestamp ? Date.parse(left.entry.timestamp) : Number.NaN;
      const rightTime = right.entry.timestamp ? Date.parse(right.entry.timestamp) : Number.NaN;
      const hasLeftTime = Number.isFinite(leftTime);
      const hasRightTime = Number.isFinite(rightTime);

      if (hasLeftTime && hasRightTime && leftTime !== rightTime) {
        return rightTime - leftTime;
      }

      if (hasLeftTime !== hasRightTime) {
        return hasLeftTime ? -1 : 1;
      }

      return right.index - left.index;
    })
    .map(({ entry }) => entry);
}

function formatInspectionLogDisplay(entry: ObservatoryInspectionLogEntry) {
  const parsed = parseInspectionLogMessage(entry.message);
  const eventLabel = entry.eventType ? formatRuntimeEntityTitle(entry.eventType) : null;

  return {
    message: parsed.message || eventLabel || 'Activity recorded',
    time: entry.timestamp ? formatInspectionLogTime(entry.timestamp) : (parsed.time ?? '—'),
    who:
      parsed.who ??
      (entry.agentId ? formatInspectionLogWho(entry.agentId) : null) ??
      (entry.taskId ? formatInspectionLogWho(entry.taskId) : null) ??
      'Runtime',
  };
}

function parseInspectionLogMessage(value: string) {
  const message = value.trim();

  if (!message) {
    return { message: '' };
  }

  const numberedActorMatch = message.match(/^\[\d+\]\s*\[([^\]]+)\]\s*(.*)$/);
  if (numberedActorMatch) {
    return {
      message: numberedActorMatch[2]?.trim() || 'Activity recorded',
      who: formatInspectionLogWho(numberedActorMatch[1] ?? ''),
    };
  }

  const parts = message
    .split(' · ')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    return { message };
  }

  const time = looksLikeTime(parts[0] ?? '') ? parts.shift() : undefined;
  const eventType = looksLikeEventType(parts[0] ?? '') ? parts.shift() : undefined;
  const who =
    parts.length >= 2 && looksLikeHumanLabel(parts[parts.length - 1] ?? '')
      ? parts.pop()
      : undefined;
  const body = parts.join(' · ').trim();
  const eventLabel = eventType ? formatRuntimeEntityTitle(eventType) : null;

  return {
    message: body && eventLabel ? `${eventLabel}: ${body}` : body || eventLabel || message,
    time,
    who: who ? formatInspectionLogWho(who) : undefined,
  };
}

function looksLikeTime(value: string) {
  return /^\d{1,2}:\d{2}\s?(AM|PM)?$/i.test(value);
}

function looksLikeEventType(value: string) {
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i.test(value);
}

function looksLikeHumanLabel(value: string) {
  return value.length <= 80 && /\s/.test(value) && !/[.!?]$/.test(value);
}

function formatInspectionLogWho(value: string) {
  const normalized = value.trim();
  if (!normalized) {
    return 'Runtime';
  }

  if (normalized.toLowerCase() === 'workflow') {
    return 'Workflow';
  }

  return formatRuntimeEntityTitle(normalized.replace(/^workflow-[a-z0-9-]+-agent-/i, ''));
}

function formatInspectionLogTime(timestamp: string) {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function capitalizeLogLevel(level: ObservatoryInspectionLogEntry['level']) {
  return `${level.charAt(0).toUpperCase()}${level.slice(1)}`;
}

function SelectionField({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.selectionField}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
