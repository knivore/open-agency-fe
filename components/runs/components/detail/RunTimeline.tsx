import { useMemo } from 'react';
import type { WorkflowDefinition } from '@/types/workflows';
import { useSearchParams } from 'next/navigation';
import { useRecording, ReplayStrip, graphEvents } from '@/components/workflow/graph/RecordedRun';
import { TabsContent } from '@/components/library/shadcn/tabs';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { ErrorAlert } from '@/components/agent-app/StatePanels';
import { Badge } from '@/components/library/shadcn/badge';
import ActivityTimeline from '@/components/app-shell/ActivityTimeline';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import WorkflowGraphCanvas from '@/components/workflow/WorkflowGraphCanvas';
import { type RunDetailView, type RunDetailData, eventStringValue } from './runView';
import { orderEventsLatestFirst, governanceEventLabel, actorLabel } from './runValues';
import { summarizeTimelineEvent } from './eventPayload';

export function RunTimeline({
  view,
  timelineQuery,
  workflowQuery,
}: {
  view: RunDetailView;
  timelineQuery: RunDetailData['timelineQuery'];
  workflowQuery: RunDetailData['workflowQuery'];
}) {
  const { run, workflow, workflowLabel, derivedTasks, derivedAgents } = view;
  const focus = useSearchParams().get('event');
  const recording = useRecording(
    run.id,
    timelineQuery.isError ? undefined : timelineQuery.data,
    focus
  );
  const { definition, events, player } = recording;
  const timelineGraphWorkflow = useMemo<WorkflowDefinition>(() => {
    if (definition) return definition;
    if (!events.length && workflow) return workflow;

    const eventAgents = new Map<string, { id: string; name: string; role: string | null }>();
    const eventTasks = new Map<
      string,
      { id: string; name: string; description: string; agent_id: string | null }
    >();

    for (const event of events) {
      const agentId = event.agent_id ?? eventStringValue(event, ['agent_id', 'agentId']);
      const taskId =
        event.task_id ??
        eventStringValue(event, ['task_id', 'taskId']) ??
        eventStringValue(event, ['current_node_id', 'currentNodeId']);
      const agentName = eventStringValue(event, ['agent_name', 'agentName', 'actor']);
      const taskName = eventStringValue(event, ['task_name', 'taskName']);

      if (agentId && !eventAgents.has(agentId)) {
        eventAgents.set(agentId, {
          id: agentId,
          name: agentName ?? agentId,
          role: null,
        });
      }
      if (taskId && !eventTasks.has(taskId)) {
        eventTasks.set(taskId, {
          id: taskId,
          name: taskName ?? taskId,
          description: '',
          agent_id: agentId,
        });
      }
    }

    for (const agent of events.length ? [] : derivedAgents) {
      if (!eventAgents.has(agent.id)) {
        eventAgents.set(agent.id, {
          id: agent.id,
          name: agent.name,
          role: typeof agent.metadata.role === 'string' ? agent.metadata.role : null,
        });
      }
    }
    for (const task of events.length ? [] : derivedTasks) {
      if (!eventTasks.has(task.id)) {
        eventTasks.set(task.id, {
          id: task.id,
          name: task.name,
          description:
            typeof task.metadata.description === 'string' ? task.metadata.description : '',
          agent_id: typeof task.metadata.agentId === 'string' ? task.metadata.agentId : null,
        });
      }
    }

    return {
      id: run.workflowId ?? run.id,
      name: workflowLabel,
      description: null,
      agent_definitions: Array.from(eventAgents.values()),
      task_definitions: Array.from(eventTasks.values()).map((task) => ({
        ...task,
        depends_on_task_ids: [],
        human_approval_required: false,
      })),
    };
  }, [
    derivedAgents,
    derivedTasks,
    run.id,
    run.workflowId,
    events,
    definition,
    workflow,
    workflowLabel,
  ]);
  const timelineGraphRuntimeEvents = useMemo(
    () => graphEvents(events, timelineGraphWorkflow),
    [events, timelineGraphWorkflow]
  );

  return (
    <TabsContent value="timeline">
      {/* Keep the recovery anchor without replacing the panel ID used by its tab. */}
      <Card id="run-timeline">
        <CardHeader>
          <CardTitle>Observability Timeline</CardTitle>
          <CardDescription>
            Summary<span hidden> from `/observability/executions/{'{id}'}/timeline`.</span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {timelineQuery.isLoading ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">Loading timeline...</p>
          ) : timelineQuery.isError ? (
            <ErrorAlert
              title="Failed to load run timeline"
              message={timelineQuery.error.message}
              onRetry={() => timelineQuery.refetch()}
            />
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">
                  Duration: {timelineQuery.data?.execution_duration_ms ?? 0} ms
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {recording.label}
                {!definition && (events.length ? ' · Event-derived graph' : ' · Reference view')}
              </p>
              {recording.run ? (
                <ReplayStrip {...recording} run={recording.run} focus={focus} showRun={false} />
              ) : focus ? (
                <p role="status">This event is unavailable for this execution.</p>
              ) : null}
              <ActivityTimeline
                empty="No timeline events recorded."
                items={orderEventsLatestFirst(events)
                  .slice(0, 20)
                  .map((event) => ({
                    id: event.id,
                    title: (
                      <button
                        type="button"
                        className="text-left hover:underline aria-current:text-primary"
                        aria-current={recording.event?.id === event.id ? 'step' : undefined}
                        onClick={() => player.seek(events.indexOf(event) + 1)}
                      >
                        {governanceEventLabel(event.event_type).replace(/[._]/g, ' ')}
                      </button>
                    ),
                    timestamp: formatRunDateTime(event.timestamp) || 'No timestamp',
                    description: (
                      <span className="line-clamp-3">{summarizeTimelineEvent(event)}</span>
                    ),
                    meta: (
                      <span className="text-xs text-muted-foreground">{actorLabel(event)}</span>
                    ),
                  }))}
              />
              {(timelineQuery.data?.events?.length ?? 0) > 20 ? (
                <p className="text-xs text-muted-foreground">
                  Showing the latest 20 events. Open Events to inspect the complete record.
                </p>
              ) : null}
              {workflowQuery.isError && !definition ? (
                <p className="text-xs text-muted-foreground">
                  Catalog unavailable. Showing recorded evidence.
                </p>
              ) : null}
              {
                <div className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[rgba(10,17,30,0.78)]">
                  {workflowQuery.isLoading && !workflow ? (
                    <p className="mb-3 text-xs text-neutral-500 dark:text-neutral-400">
                      Loading workflow definition. Showing runtime-derived graph details.
                    </p>
                  ) : null}
                  <WorkflowGraphCanvas
                    workflow={timelineGraphWorkflow}
                    readOnly
                    includeTools
                    includeMemories
                    replay={player}
                    runtimeEvents={timelineGraphRuntimeEvents}
                    hideRuntimeRunFilter
                    className="h-140 min-h-105"
                  />
                </div>
              }
            </>
          )}
        </CardContent>
      </Card>
    </TabsContent>
  );
}
