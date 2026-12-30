import { memo, type ReactNode } from 'react';
import { Armchair, ArrowUpRight, LocateFixed, MapPin, Pause } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { WorkLink } from './WorkLink';
import { workPath } from './workPath';
import type { ObservatoryAgent, ObservatoryMap } from '../engine/world/layoutTypes';
import type { AgentBrief } from './agentBrief';
import type { Person, Work } from './activity';
import type { AgentContext, RoomVisit } from './useAgentContext';
import styles from './AgentDetails.module.css';

export type { AgentContext } from './useAgentContext';

type Props = {
  floor: ObservatoryMap;
  person?: Person;
  agent?: ObservatoryAgent;
  item?: Work;
  brief?: AgentBrief;
  travelling: boolean;
  context?: AgentContext;
  onObject: (id: string) => void;
  children?: ReactNode;
  inlineRecord?: boolean;
};

const time = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});

// An agent can have hundreds of pending requests. Avoid rebuilding the
// option list on every camera and animation update.
const TaskOptions = memo(function TaskOptions({ tasks }: { tasks: Work[] }) {
  return tasks.map((task, index) => (
    <option key={task.key} value={task.key}>
      {index + 1}. {task.status} ·{' '}
      {task.title.length > 85 ? task.title.slice(0, 82) + '…' : task.title}
    </option>
  ));
});

export function StaffRecord({
  duties,
  visits,
  open,
}: {
  duties: string[];
  visits?: RoomVisit[];
  open?: boolean;
}) {
  return (
    <div className={styles.record}>
      {duties.length > 0 ? (
        <>
          <strong>Responsibilities</strong>
          <ul>
            {duties.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      ) : (
        open && <p>No responsibilities listed.</p>
      )}
      {visits && (
        <details className={styles.movement} open={open}>
          <summary>Movement history ({visits.length})</summary>
          <p>Room changes observed on screen during this visit.</p>
          {visits.length > 0 && (
            <ol>
              {visits.map(({ at, level, room }, index) => (
                <li key={at + level + room}>
                  <MapPin size={14} aria-hidden />
                  <span>
                    {room}
                    <small>
                      {level}
                      {index === 0 && ' · Last seen'}
                    </small>
                  </span>
                  <time dateTime={new Date(at).toISOString()}>{time.format(at)}</time>
                </li>
              ))}
            </ol>
          )}
        </details>
      )}
    </div>
  );
}

export function AgentDetails({
  floor,
  person,
  agent,
  item,
  brief,
  travelling,
  context,
  onObject,
  children,
  inlineRecord = true,
}: Props) {
  const review = item?.approval || item?.reviewId;
  const href = workPath(item);
  // A visiting sprite may be on a different floor from its assigned desk.
  // Do not send a home object ID to the current floor's camera.
  const workstation =
    !travelling && floor.objects.find((o) => o.id === agent?.runtime?.targetObjectId);
  const ended =
    item?.endedAt && Number.isFinite(Date.parse(item.endedAt))
      ? new Date(item.endedAt).toLocaleString()
      : undefined;
  const latest = item?.history?.[0];
  const status = brief?.status ?? item?.status;
  return (
    <>
      <div className={styles.screen}>
        {status && (
          <strong role="status" className={styles.signal} data-status={status}>
            {status}
          </strong>
        )}
        {ended && <p>{ended}</p>}
        {context && person && context.tasks.length > 1 && (
          <label className={styles.tasks}>
            Active work ({context.tasks.length})
            <NativeSelect
              value={item?.key ?? ''}
              onChange={(event) => context.onTask(event.target.value)}
            >
              <TaskOptions tasks={context.tasks} />
            </NativeSelect>
          </label>
        )}
        {item && item.title.length > 100 ? (
          <details key={item.key} className={styles.summary}>
            <summary>{item.title.slice(0, 95).trimEnd()}…</summary>
            <p>{item.title}</p>
          </details>
        ) : (
          item && person && <strong>{item.title}</strong>
        )}
        {brief && (
          <dl className={styles.brief} aria-label="Agent activity">
            {item?.step && (
              <div>
                <dt>Step</dt>
                <dd>{item.step}</dd>
              </div>
            )}
            {brief.why && (
              <div>
                <dt>Why</dt>
                <dd>{brief.why}</dd>
              </div>
            )}
          </dl>
        )}
        {latest && person && (
          <p>
            {latest.label}
            {latest.at && Number.isFinite(Date.parse(latest.at)) && (
              <time dateTime={latest.at}> · {time.format(Date.parse(latest.at))}</time>
            )}
          </p>
        )}
        {!person && item?.agentId && <p>{item.agentId}</p>}
        {item &&
          !person &&
          !item.agentId &&
          !item.endedAt &&
          !['completed', 'failed', 'cancelled'].includes(item.status) && <p>No agent assigned</p>}
      </div>
      {brief && (
        <dl className={styles.brief} aria-label="Agent location">
          {brief.place && (
            <div>
              <dt>Now in</dt>
              <dd>{brief.place}</dd>
            </div>
          )}
          {brief.location && (
            <div>
              <dt>Visit</dt>
              <dd>{brief.location}</dd>
            </div>
          )}
          {brief.heading && (
            <div>
              <dt>Heading to</dt>
              <dd>{brief.heading}</dd>
            </div>
          )}
          {brief.action && (
            <div>
              <dt>Activity</dt>
              <dd>{brief.action}</dd>
            </div>
          )}
        </dl>
      )}
      <div className={styles.actions}>
        {href && (
          <Button asChild size="sm">
            <WorkLink href={href}>
              {review ? 'Review request' : 'View run'} <ArrowUpRight aria-hidden />
            </WorkLink>
          </Button>
        )}
        {context && person && agent && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={context.following ? context.onPause : context.onFollow}
          >
            {context.following ? <Pause aria-hidden /> : <LocateFixed aria-hidden />}
            {context.following ? 'Pause follow' : 'Follow agent'}
          </Button>
        )}
        {workstation && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onObject(workstation.id)}
          >
            <Armchair aria-hidden /> View station
          </Button>
        )}
        {children}
      </div>
      {inlineRecord && person && (
        <StaffRecord key={person.id} duties={brief?.duties ?? []} visits={context?.visits} />
      )}
    </>
  );
}
