import { useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowUpRight,
  Clock3,
  ListChecks,
  MessageCircle,
  RefreshCw,
  Send,
} from 'lucide-react';
import { AppDialog } from '@/components/app-shell/AppOverlay';
import { Button } from '@/components/library/shadcn/button';
import { Textarea } from '@/components/library/shadcn/textarea';
import { runPath } from '@/components/workspace/dashboard';
import { isApiError } from '@/lib/api/errors';
import { useAgentChat } from './useAgentChat';
import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { Dashboard } from '@/components/workspace/useDashboard';
import { WorkLink } from './WorkLink';
import { workPath } from './workPath';
import type { Person, Work } from './activity';
import { Portrait } from './SelectionDetails';
import { agentActivity } from './agentActivity';
import styles from './AgentWindow.module.css';

type Props = {
  accountId?: string;
  person?: Person;
  asset?: ObservatoryAssetDefinition;
  resident: boolean;
  work: Work[];
  dashboard: Dashboard;
  loading: boolean;
  onClose: () => void;
  restoreFocus: () => void;
};

const stamp = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function RunLink({ runId, status }: { runId: string; status?: string }) {
  return (
    <WorkLink className={styles.runLink} href={runPath(runId)}>
      View run{status && ' · ' + status.replaceAll('_', ' ')}
      <ArrowUpRight size={15} aria-hidden />
    </WorkLink>
  );
}

function WorkRow({ item }: { item: Work }) {
  const href = workPath(item);
  const label = (
    <>
      <span className={styles.detail}>
        <strong>{item.step || item.title}</strong>
        {item.step && item.step !== item.title && <span>{item.title}</span>}
      </span>
      <span className={styles.state}>
        {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
        {item.endedAt && Number.isFinite(Date.parse(item.endedAt)) && (
          <time dateTime={item.endedAt}>
            {stamp.format(new Date(item.endedAt))}
          </time>
        )}
      </span>
    </>
  );
  return href ? (
    <WorkLink href={href} className={styles.row}>
      {label}
      <ArrowUpRight size={15} aria-hidden />
    </WorkLink>
  ) : (
    <div className={styles.row}>{label}</div>
  );
}

export function AgentWindow({
  accountId,
  person,
  asset,
  resident,
  work,
  dashboard,
  loading,
  onClose,
  restoreFocus,
}: Props) {
  const log = useRef<HTMLDivElement>(null);
  const workflows = dashboard.workflows.data?.items ?? [];
  const current = person
    ? work.filter((item) => item.agentId === person.id)
    : [];
  const workflow =
    !resident && person
      ? (workflows.find(
          (w) =>
            current.some((item) => item.workflowId === w.id) &&
            w.agent_definitions?.some((a) => a.id === person.id)
        ) ??
        workflows.find((w) =>
          w.agent_definitions?.some((a) => a.id === person.id)
        ))
      : undefined;

  const runStatus = (id: string) =>
    dashboard.events.get(id)?.terminal ?? dashboard.snapshots.get(id)?.status;
  const recent = person
    ? agentActivity(
        person.id,
        [...dashboard.snapshots.values()],
        workflows,
        dashboard.events,
        work
      )
    : [];
  const {
    key,
    thread,
    update,
    identified,
    history,
    availability,
    latest,
    modelStatus,
    canAssign,
    task,
    turns,
    send,
  } = useAgentChat({
    accountId,
    id: person?.id,
    workflowId: workflow?.id,
    resident,
    current,
    recent,
    runStatus,
  });
  const newest = turns.at(-1);
  useEffect(() => {
    if (!log.current) return;
    log.current.scrollTop = log.current.scrollHeight;
    if (thread.pending) log.current.scrollIntoView({ block: 'nearest' });
    // Prepending older messages should leave the reader at their current spot.
  }, [key, thread.pending, newest?.id, newest?.execution_status]);
  if (!person) return null;

  const { name } = person;
  const modelCheck = latest && modelStatus && (
    <div
      className={styles.model}
      data-state={availability.isError ? 'unverified' : modelStatus}
    >
      <span role="status">
        <strong>{latest.model_name}</strong>
        {' · '}
        {availability.isError
          ? 'Check failed'
          : modelStatus === 'available'
            ? 'Available'
            : modelStatus === 'unavailable'
              ? 'Unavailable'
              : 'Unverified'}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={availability.isFetching}
        aria-label="Check model availability"
        onClick={() => void availability.refetch()}
      >
        <RefreshCw aria-hidden size={14} />
        {availability.isFetching ? 'Checking…' : 'Recheck'}
      </Button>
    </div>
  );
  return (
    <AppDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreFocus();
      }}
      size="sm"
      contentClassName="sm:p-0"
      title={name}
      description={person.role || 'Office agent'}
      icon={
        <span className={styles.portrait}>
          <Portrait asset={asset} />
        </span>
      }
      bodyClassName={styles.content}
      footer={
        !identified ? (
          <p role="status">
            Chat is unavailable until the office can identify this agent.
          </p>
        ) : !latest && history.isError ? (
          <div className={styles.historyError}>
            <p role="alert">
              {isApiError(history.error) && history.error.status === 403
                ? 'You don’t have access to this chat.'
                : 'Couldn’t load this conversation.'}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void history.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : !latest ? (
          <p role="status">Loading conversation…</p>
        ) : latest.unavailable_reason ? (
          <div className={styles.blocked}>
            {modelCheck}
            <p role="status">{latest.unavailable_reason}</p>
            {modelStatus === 'unavailable' && (
              <Link href="/models">
                View models <ArrowUpRight aria-hidden size={14} />
              </Link>
            )}
          </div>
        ) : (
          <form
            data-assistant-private
            className={styles.composer}
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {modelCheck}
            {canAssign && (
              <div
                role="group"
                aria-label="Message type"
                className={styles.modes}
              >
                <Button
                  type="button"
                  size="sm"
                  variant={task ? 'ghost' : 'secondary'}
                  aria-pressed={!task}
                  disabled={!!thread.pending}
                  onClick={() => update({ task: false, error: undefined })}
                >
                  <MessageCircle aria-hidden />
                  Chat
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={task ? 'secondary' : 'ghost'}
                  aria-pressed={task}
                  disabled={!!thread.pending}
                  onClick={() => update({ task: true, error: undefined })}
                >
                  <ListChecks aria-hidden />
                  Assign task
                </Button>
              </div>
            )}
            {task &&
              (latest.task_tools.length ? (
                <details className={styles.tools}>
                  <summary>
                    {latest.task_tools.length}{' '}
                    {latest.task_tools.length === 1 ? 'tool' : 'tools'}{' '}
                    available for this run
                  </summary>
                  <ul>
                    {latest.task_tools.map((tool, i) => (
                      <li key={i}>
                        {tool.name}
                        {tool.requires_approval && ' · Approval required'}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <small>
                  Text tasks only. This agent has no tools available for this
                  run.
                </small>
              ))}
            {thread.error && <p role="alert">{thread.error}</p>}
            <div>
              <Textarea
                aria-label={task ? 'Task for ' + name : 'Message ' + name}
                rows={2}
                maxLength={2000}
                placeholder={
                  task
                    ? 'Describe the task and the result you need…'
                    : 'Message ' + name + '…'
                }
                value={thread.draft}
                disabled={!!thread.pending}
                onChange={(e) =>
                  update({
                    draft: e.target.value,
                    error: undefined,
                    requestId: undefined,
                  })
                }
                onKeyDown={(e) => {
                  if (
                    !task &&
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    !window.matchMedia('(pointer: coarse)').matches
                  ) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <Button
                type="submit"
                size={task ? 'default' : 'icon'}
                disabled={!thread.draft.trim() || !!thread.pending}
                aria-label={
                  task ? 'Start run with ' + name : 'Send message to ' + name
                }
              >
                {task ? 'Start run' : <Send aria-hidden />}
              </Button>
            </div>
            <small>
              {latest.uses_default_model &&
                'Uses the workspace default model. '}
              {latest.capability_source === 'unverified' &&
                'Model capabilities unverified. '}
              {task
                ? 'Only this task is sent. Required approvals still apply.'
                : 'Chat is saved to your account.'}
              {!task &&
                latest.task_unavailable_reason &&
                ' ' + latest.task_unavailable_reason}
            </small>
          </form>
        )
      }
    >
      <section>
        <h3>
          <Activity aria-hidden size={16} />
          Current work
        </h3>
        {loading && <p role="status">Live updates are delayed.</p>}
        {current.length
          ? current.map((item) => <WorkRow key={item.key} item={item} />)
          : !loading && <p>No active tasks</p>}
      </section>
      <section>
        <h3>
          <Clock3 aria-hidden size={16} />
          Recent activity
        </h3>
        {recent.length ? (
          recent.map((item) => <WorkRow key={item.key} item={item} />)
        ) : (
          <p>
            {dashboard.runs.isPending
              ? 'Loading activity…'
              : dashboard.runs.isError
                ? 'Recent activity unavailable'
                : 'No recent activity'}
          </p>
        )}
      </section>
      <section data-assistant-private>
        <h3>
          {latest?.unavailable_reason ? 'Chat history' : 'Chat with ' + name}
        </h3>
        {history.hasNextPage && (
          <Button
            variant="ghost"
            size="sm"
            disabled={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            {history.isFetchingNextPage
              ? 'Loading…'
              : history.isFetchNextPageError
                ? 'Retry earlier messages'
                : 'Show earlier messages'}
          </Button>
        )}
        {latest?.unavailable_reason && !turns.length && (
          <p>No saved messages</p>
        )}
        {latest &&
          !latest.unavailable_reason &&
          !turns.length &&
          !thread.pending && (
            <p>
              {canAssign
                ? 'Ask about work, or choose Assign task to start a run.'
                : 'Ask about current or recent work.'}
            </p>
          )}
        <div
          ref={log}
          role="log"
          aria-label={'Conversation with ' + name}
          className={styles.log}
        >
          {turns.map((turn) => (
            <div key={turn.id}>
              <p className={styles.question}>{turn.message}</p>
              <p>
                {turn.reply}
                {turn.execution_id && (
                  <RunLink
                    runId={turn.execution_id}
                    status={
                      turn.execution_status ?? runStatus(turn.execution_id)
                    }
                  />
                )}
              </p>
            </div>
          ))}
          {thread.pending && (
            <div>
              <p className={styles.question}>{thread.pending}</p>
              <p role="status">
                {task ? 'Starting run…' : name + ' is replying…'}
              </p>
            </div>
          )}
        </div>
      </section>
    </AppDialog>
  );
}
