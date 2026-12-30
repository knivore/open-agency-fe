import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Clock3, Inbox, Sparkle } from 'lucide-react';
import PageHeader from '@/components/app-shell/PageHeader';
import { Button } from '@/components/library/shadcn/button';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import { workDetail, type Work } from './activity';
import type { Display } from './officeDisplays';
import { Glint } from './OfficeStations';
import type { OfficeBoards, SummaryBoard } from './useOfficeBoards';
import displays from './OfficeDisplays.module.css';
import styles from './OfficeWorkspace.module.css';

const feedLabels = { live: 'Live', connecting: 'Connecting', delayed: 'Updates delayed' };
export type OfficeFeed = keyof typeof feedLabels;
export type FloorAgent = { id: string; name: string; task?: Work; onBreak: boolean };

type Props = {
  data: OfficeBoards;
  feed: OfficeFeed;
  agents: FloorAgent[];
  openAgent: (id: string, trigger: HTMLButtonElement) => void;
  collapsed: boolean;
  onRosterChange: (collapsed: boolean) => void;
  size: ObservatoryMap['size'];
  name: (id: string) => string;
  openBoard: (board: SummaryBoard, trigger: HTMLButtonElement) => void;
  children: ReactNode;
  outdoors: boolean;
  panel?: Display;
};

export function agentStatus({ task, name, onBreak }: FloorAgent, feed: OfficeFeed) {
  if (!task) {
    // A stale feed cannot establish that an agent is idle. The header
    // already communicates the connection state for the whole floor.
    if (feed !== 'live') return;
    return onBreak ? 'On break' : 'Idle';
  }
  if (task.approval) return 'Awaiting approval';
  const detail = workDetail(task, name);
  if (task.status === 'running' && detail !== task.workflowId && detail !== 'Run ' + task.runId)
    return detail;
  return task.status.charAt(0).toUpperCase() + task.status.slice(1);
}

function FloorRoster({
  agents,
  feed,
  openAgent,
  collapsed,
  onRosterChange,
}: Pick<Props, 'agents' | 'feed' | 'openAgent' | 'collapsed' | 'onRosterChange'>) {
  const rowsId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  // Only an explicit toggle changes the saved layout and camera framing.
  const [preview, setPreview] = useState(false);
  const Chevron = collapsed ? ChevronLeft : ChevronRight;
  useEffect(() => {
    if (!preview) return;
    // Hover leaves focus on the canvas. Dismiss the preview before the
    // same Escape reaches a station or resets the camera.
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (rows.current?.contains(document.activeElement)) toggle.current?.focus();
      setPreview(false);
    }
    document.addEventListener('keydown', dismiss, true);
    return () => document.removeEventListener('keydown', dismiss, true);
  }, [preview]);

  return (
    <section
      aria-label="On this floor"
      className={styles.roster}
      onPointerEnter={(event) => {
        if (collapsed && event.pointerType === 'mouse' && !event.buttons) setPreview(true);
      }}
      onPointerLeave={() => {
        if (!rows.current?.contains(document.activeElement)) setPreview(false);
      }}
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget) &&
          !event.currentTarget.matches(':hover')
        )
          setPreview(false);
      }}
    >
      <h2>
        <Button
          ref={toggle}
          type="button"
          variant="ghost"
          size="sm"
          className={styles.toggle}
          aria-controls={rowsId}
          aria-expanded={!collapsed || preview}
          title={collapsed ? 'Keep agent list open' : 'Collapse agent list'}
          onClick={() => {
            setPreview(false);
            onRosterChange(!collapsed);
          }}
        >
          <span className={styles.rosterLabel}>On this floor</span>
          <span className={styles.count}>{agents.length}</span>
          <Chevron className="size-4" aria-hidden />
        </Button>
      </h2>
      <div ref={rows} id={rowsId} className={styles.rows} hidden={collapsed && !preview}>
        {agents.length === 0 && <p>{feed === 'live' ? 'No agents here' : feedLabels[feed]}</p>}
        {agents.map((agent) => {
          const Icon = agent.task?.approval ? Inbox : Sparkle;
          const status = agentStatus(agent, feed);
          return (
            <button
              key={agent.id}
              type="button"
              data-urgent={agent.task?.approval}
              onClick={(event) => {
                // A preview row will be hidden when the agent window closes.
                openAgent(
                  agent.id,
                  preview && toggle.current ? toggle.current : event.currentTarget
                );
                setPreview(false);
              }}
            >
              <strong>
                <Icon size={14} aria-hidden />
                {agent.name}
              </strong>
              {status && <span>{status}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

// A review or workflow title can contain a whole paragraph. Keep its full
// text on the board so updates cannot push the office out of view.
function shortLabel(value: string, limit = 48) {
  const characters = Array.from(value);
  return characters.length > limit
    ? characters
        .slice(0, limit - 1)
        .join('')
        .trimEnd() + '…'
    : value;
}

// The floor can show technical IDs while a workflow definition is loading.
// Use a count in the sentence until a human-readable name is available.
function owner(item: Work, name: Props['name']) {
  if (!item.agentId) return '';
  const full = name(item.agentId).trim();
  return full === item.agentId ? '' : full;
}

function Running({ data, name }: Pick<Props, 'data' | 'name'>) {
  const { current, boards } = data;
  const first = current[0];
  if (!first) return <span>{boards.running.empty}</span>;
  const sameWorkflow =
    !!first.workflowId && current.every((w) => w.workflowId === first.workflowId);
  const hasTitle = first.title !== first.workflowId && first.title !== 'Run ' + first.runId;
  const task =
    current.length === 1 && (first.step || hasTitle)
      ? workDetail(first, owner(first, name))
      : hasTitle
        ? first.title
        : undefined;
  const owners = [...new Map(current.map((w) => [w.agentId, owner(w, name)])).values()];
  if (
    task &&
    (current.length === 1 || sameWorkflow) &&
    owners.length <= 2 &&
    owners.every(Boolean)
  ) {
    const short = owners.map((n) => n.split(/\s+/)[0]);
    const names = new Set(short).size === short.length ? short : owners;
    return (
      <>
        <span>{names.map((n) => shortLabel(n, 24)).join(' and ')}</span>{' '}
        {names.length === 1 ? 'is' : 'are'} working on {shortLabel(task)}.
      </>
    );
  }
  return (
    <>
      <span>
        {current.length} {current.length === 1 ? 'run' : 'runs'} in progress
      </span>
      {sameWorkflow && task ? ' for ' + shortLabel(task) : ''}.
    </>
  );
}

function Attention({ data, name }: Pick<Props, 'data' | 'name'>) {
  const { approvals, boards, failure } = data;
  if (approvals.length > 1)
    return (
      <>
        <span>{approvals.length} requests</span> need your approval.
      </>
    );
  if (approvals.length === 1) {
    const request = approvals[0];
    const agent = owner(request, name).split(/\s+/)[0];
    return (
      <>
        {agent ? shortLabel(agent, 24) + ' needs ' : 'A request needs '}
        <span>your approval</span>
        {request.title && request.title !== request.workflowId
          ? ' for “' + shortLabel(request.title) + '”'
          : ''}
        .
      </>
    );
  }
  if (failure) {
    const workflow = boards.reviews.rows[0]?.detail;
    return (
      <>
        <span>A run failed</span>
        {workflow && workflow !== failure.workflowId ? ' in ' + shortLabel(workflow) : ''}.
      </>
    );
  }
  return (
    <span>
      {boards.reviews.empty === 'All clear' ? 'No pending approvals' : boards.reviews.empty}
    </span>
  );
}

export function OfficeWorkspace({
  data,
  feed,
  agents,
  openAgent,
  collapsed,
  onRosterChange,
  name,
  size,
  openBoard,
  children,
  outdoors,
  panel,
}: Props) {
  const { boards, next } = data;
  const upcoming = boards.next.rows[0];
  function jump(id: SummaryBoard, text: ReactNode) {
    const board = boards[id];
    const Icon = id === 'reviews' ? Inbox : id === 'next' ? Clock3 : undefined;
    return (
      <button
        type="button"
        data-summary={id}
        data-urgent={id === 'reviews' && !!(data.approvals.length || data.failure)}
        aria-expanded={panel === id}
        className={styles.jump}
        onClick={(event) => openBoard(id, event.currentTarget)}
      >
        {Icon && <Icon size={16} aria-hidden />}
        <span>
          {text}
          {board.delayed && board.rows.length > 0 && <small> (updates delayed)</small>}
        </span>
      </button>
    );
  }
  return (
    <div
      className={styles.layout}
      data-outdoors={outdoors}
      data-collapsed={collapsed && !outdoors}
      style={{ '--floor-ratio': size.width / size.height } as CSSProperties}
    >
      <section className={styles.brief} aria-label="Office summary">
        <div className={styles.heading}>
          <PageHeader title="Agents at work" className={styles.title} compact />
          <span role="status" className={styles.feed} data-live={feed === 'live'}>
            {feedLabels[feed]}
          </span>
        </div>
        {jump('running', <Running data={data} name={name} />)}
        <div className={styles.footer}>
          {jump('reviews', <Attention data={data} name={name} />)}
          {jump(
            'next',
            upcoming ? (
              <>
                Next run · {shortLabel(upcoming.detail, 32)}{' '}
                {upcoming.label === boards.next.compact ? 'at' : 'on'}{' '}
                <time dateTime={next[0].next_fire_at!}>{upcoming.label}</time>
              </>
            ) : (
              boards.next.empty
            )
          )}
          <p className={styles.explain}>
            <Glint className={styles.sparkle} />
            <span>
              {outdoors
                ? 'Select a building to enter the office. The summary takes you straight to its boards.'
                : 'Select an agent to see their work. A sparkle marks an object you can use.'}
            </span>
          </p>
        </div>
      </section>
      <div className={styles.stage}>
        <div
          className={styles.frame + ' ' + displays.world}
          data-office-frame=""
          role="group"
          aria-label="Office scene"
          data-open={!!panel || undefined}
        >
          {children}
        </div>
        {!outdoors && (
          <FloorRoster
            agents={agents}
            feed={feed}
            openAgent={openAgent}
            collapsed={collapsed}
            onRosterChange={onRosterChange}
          />
        )}
      </div>
    </div>
  );
}
