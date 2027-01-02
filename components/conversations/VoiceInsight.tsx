import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  FileText,
  GitFork,
  MicOff,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/library/shadcn/dialog';
import { Button } from '@/components/library/shadcn/button';
import { runPath } from '@/components/workspace/dashboard';
import { eventTask, orderedEvents } from '@/lib/executionLinks';
import type { AgentRun, ExecutionEventRecord } from '@/types/runtime';
import { AgentSignal } from './AgentSignal';
import { latestHandoff, type Team, type recordedActivity } from './VoiceTeams';
import type { InsightRequest } from './voiceWindowState';
import type { VoiceLink } from './VoiceHome';
import styles from './insight.module.css';

const titles = {
  progress: ['Run progress', Activity],
  agent: ['Agent activity', AudioLines],
  handoff: ['Recorded handoff', GitFork],
  result: ['Latest reply', FileText],
} as const;

function recordedAt(timestamp?: string) {
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return;
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function Person({
  group,
  index,
  state,
}: {
  group: Team;
  index: number;
  state: string;
}) {
  return (
    <div className={styles.person}>
      <AgentSignal
        color={group.colors[index]}
        role={group.roles[index]}
        state={state}
      />
      <strong>{group.members[index]}</strong>
      <small>{group.roles[index] || state}</small>
    </div>
  );
}

function Facts({ rows }: { rows: [string, unknown][] }) {
  return (
    <dl className={styles.facts}>
      {rows.map(([key, value]) =>
        typeof value === 'string' && value.trim() ? (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ) : null
      )}
    </dl>
  );
}

const readable = (text: string) => text.replaceAll(/[._]/g, ' ');

export function VoiceInsight({
  request,
  group,
  run,
  events,
  agent,
  activity,
  loading,
  answer,
  links,
  speaker,
  onStop,
  onClose,
  children,
}: {
  request: InsightRequest;
  group?: Team;
  run?: AgentRun;
  events?: ExecutionEventRecord[];
  agent?: number;
  activity: ReturnType<typeof recordedActivity>;
  loading: boolean;
  answer?: string;
  links: VoiceLink[];
  speaker?: string;
  onStop?: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [title, Icon] = titles[request.kind];
  function details() {
    if (request.kind === 'result')
      return (
        <>
          <p className={styles.reply}>
            {answer || 'No reply is available for this turn.'}
          </p>
          {links.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.title}
              <ArrowUpRight size={16} />
            </Link>
          ))}
        </>
      );
    if (loading && !events) return <p role="status">Checking activity…</p>;
    if (!group)
      return children ? (
        <>
          <p>Choose a workflow to inspect.</p>
          {children}
        </>
      ) : (
        <p>
          {request.kind === 'agent'
            ? 'No matching agent in your available workflows.'
            : 'No workflow team is available.'}
        </p>
      );
    if (request.kind === 'agent' && agent === undefined)
      return (
        <p>
          More than one team member has this name. Open the workflow to check
          their roles.
        </p>
      );
    if (group.runs.length > 1)
      return (
        <>
          <p>Choose a run to inspect.</p>
          {group.runs.map((item) => (
            <Link key={item.id} href={runPath(item.id)}>
              {item.id}
              <ArrowUpRight size={16} />
            </Link>
          ))}
        </>
      );
    const absent = run
      ? 'Run details are unavailable.'
      : 'No active run for this team.';
    if (request.kind === 'handoff') {
      const sent = run && events && latestHandoff(group, run.id, events);
      if (!sent)
        return (
          <p>
            {events
              ? 'No completed handoff was verified for this run.'
              : absent}
          </p>
        );
      const data = sent.event.payload;
      return (
        <>
          <div className={styles.transfer}>
            <Person group={group} index={sent.from} state="Sent" />
            <div role="img" aria-label="sent to">
              <ArrowRight aria-hidden />
            </div>
            <Person group={group} index={sent.to} state="Received" />
          </div>
          <Facts
            rows={[
              ['From task', data?.source_task_id],
              ['To task', data?.target_task_id],
              ['Connection', data?.edge_id],
              ['Recorded', recordedAt(sent.event.timestamp)],
            ]}
          />
        </>
      );
    }
    const log =
      run && events
        ? orderedEvents(run.id, events).filter(
            (event) => !event.workflow_id || event.workflow_id === group.id
          )
        : [];
    if (agent !== undefined) {
      const id = group.ids[agent];
      const last =
        id && group.ids.lastIndexOf(id) === group.ids.indexOf(id)
          ? log.findLast((event) => event.agent_id === id)
          : undefined;
      const state =
        activity.current?.index === agent
          ? activity.current.label
          : activity.handoff?.from === agent
            ? 'Sent'
            : activity.handoff?.to === agent
              ? 'Received'
              : 'Assigned';
      return (
        <>
          <Person group={group} index={agent} state={state} />
          <Facts
            rows={[
              ['State', state],
              ['Last event', last && readable(last.event_type)],
              ['Task', eventTask(last)],
              ['Recorded', recordedAt(last?.timestamp)],
            ]}
          />
          {!events && <p>{absent}</p>}
        </>
      );
    }
    if (!run) return <p>{absent}</p>;
    const last = log.at(-1);
    return (
      <>
        <h3>{readable(run.status)}</h3>
        <Facts
          rows={[
            ['Events recorded', events && String(log.length)],
            ['Latest event', last && readable(last.event_type)],
            ['Task', eventTask(last)],
            ['Recorded', recordedAt(last?.timestamp)],
          ]}
        />
        {!events && <p>{absent}</p>}
      </>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        hideCloseButton
        className={styles.sheet + ' translate-x-0'}
        overlayClassName={styles.veil}
      >
        <header>
          <DialogTitle className={styles.title}>
            <Icon size={17} aria-hidden />
            {title}
          </DialogTitle>
          <DialogClose asChild>
            <Button size="icon" variant="ghost" aria-label="Close window">
              <X />
            </Button>
          </DialogClose>
        </header>
        <DialogDescription className={styles.subject}>
          {request.kind === 'result'
            ? 'Conversation'
            : group?.name || 'Workflow teams'}
        </DialogDescription>
        {details()}
        {request.kind !== 'result' && group && group.runs.length <= 1 && (
          <Link
            href={
              run
                ? runPath(run.id)
                : '/workflows/' + encodeURIComponent(group.id)
            }
          >
            {run ? 'Open run' : 'Open workflow'}{' '}
            <ArrowUpRight size={16} aria-hidden />
          </Link>
        )}
        <footer>
          <span role="status">
            {speaker
              ? speaker + ' speaking'
              : onStop
                ? 'Say “Close window”'
                : 'Voice off'}
          </span>
          {onStop && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Turn voice off"
              onClick={onStop}
            >
              <MicOff />
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="ghost">Back to Voice</Button>
          </DialogClose>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
