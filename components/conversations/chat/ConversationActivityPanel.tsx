import { Badge } from '@/components/library/shadcn/badge';
import { AssistantMarkdown } from '@/components/conversations/AssistantMarkdown';
import type { ConversationTurnActivity } from './turns';
import { visibleActivityEvents, activityEventStatus, activityTitle } from './activity';
import { formatTimestamp } from './conversationLabels';

export function ConversationActivityPanel({
  activity,
  mainAgentName,
  live = false,
}: {
  activity: ConversationTurnActivity;
  mainAgentName: string;
  live?: boolean;
}) {
  const events = visibleActivityEvents(activity.events);
  const completedCount = events.filter(
    (event) => activityEventStatus(event) === 'completed'
  ).length;
  const failedCount = events.filter((event) => activityEventStatus(event) === 'failed').length;
  const hasDraft = activity.draftText.trim().length > 0;
  const statusLabel =
    activity.status === 'failed'
      ? 'Failed'
      : activity.status === 'cancelled'
        ? 'Cancelled'
        : activity.status === 'completed'
          ? 'Completed'
          : 'Running';

  if (events.length === 0 && !hasDraft && !live) {
    return null;
  }

  return (
    <details
      className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white/90 px-4 py-3 text-sm shadow-sm shadow-primary/5 open:space-y-3"
      open={live}
    >
      <summary className="cursor-pointer select-none text-sm font-medium text-slate-800">
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>{live ? `${mainAgentName} activity` : 'Activity'}</span>
          <Badge variant={activity.status === 'failed' ? 'destructive' : 'outline'}>
            {statusLabel}
          </Badge>
          {events.length > 0 ? (
            <span className="text-xs font-normal text-slate-500">
              {completedCount}/{events.length} steps
              {failedCount > 0 ? `, ${failedCount} failed` : ''}
            </span>
          ) : null}
        </span>
      </summary>

      <div className="space-y-2">
        {events.length === 0 ? (
          <p className="text-xs leading-5 text-slate-500">Waiting for activity updates...</p>
        ) : (
          <ol className="space-y-2">
            {events.map((event) => {
              const status = activityEventStatus(event);
              return (
                <li key={event.id} className="flex gap-3 rounded-lg bg-slate-50 px-3 py-2">
                  <span
                    className={[
                      'mt-1 h-2.5 w-2.5 shrink-0 rounded-full',
                      status === 'completed'
                        ? 'bg-emerald-500'
                        : status === 'failed'
                          ? 'bg-red-500'
                          : status === 'cancelled'
                            ? 'bg-slate-400'
                            : 'bg-sky-500',
                    ].join(' ')}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="font-medium text-slate-800">{activityTitle(event)}</p>
                      <span className="text-xs text-slate-500">
                        {formatTimestamp(event.occurred_at)}
                      </span>
                    </div>
                    {event.detail ? (
                      <p className="mt-1 text-xs leading-5 text-slate-600">{event.detail}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {hasDraft ? (
          <div className="rounded-xl border border-border bg-accent px-3 py-2">
            <div className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              Draft response
            </div>
            <div
              className="max-w-none wrap-break-word whitespace-pre-wrap text-primary"
              style={{ tabSize: 8 }}
            >
              <AssistantMarkdown>{activity.draftText}</AssistantMarkdown>
            </div>
          </div>
        ) : null}
      </div>
    </details>
  );
}
