import { useMemo } from 'react';
import type { WorkflowDefinition } from '@/types/workflows';
import {
  workflowRunToGraphRuntimeEvents,
  workflowExecutionEventsToGraphRuntimeEvents,
} from '@/lib/workflows/workflowGraphAdapter';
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
  const { workflowIdFromUrl, run, workflow, workflowLabel, derivedTasks, derivedAgents } = view;
  const timelineEventsPayloadSignature = useMemo(
    () => JSON.stringify(timelineQuery.data?.events ?? []),
    [timelineQuery.data?.events]
  );
  const timelineRunSignature = useMemo(
    () =>
      JSON.stringify({
        id: run.id,
        workflowId: run.workflowId ?? null,
        runtimeAdapterId: run.runtimeAdapterId ?? null,
        status: run.status,
        createdAt: run.createdAt ?? null,
        startedAt: run.startedAt ?? null,
        completedAt: run.completedAt ?? null,
        updatedAt: run.updatedAt ?? null,
        currentNodeId: run.currentNodeId ?? null,
        triggerType: run.triggerType ?? null,
        workerId: run.workerId ?? null,
        error: run.error ?? null,
        outputPayload: run.outputPayload ?? null,
        metadata: run.metadata ?? null,
      }),
    [
      run.completedAt,
      run.createdAt,
      run.currentNodeId,
      run.error,
      run.id,
      run.metadata,
      run.outputPayload,
      run.runtimeAdapterId,
      run.startedAt,
      run.status,
      run.triggerType,
      run.updatedAt,
      run.workerId,
      run.workflowId,
    ]
  );
  const timelineGraphWorkflow = useMemo<WorkflowDefinition>(() => {
    if (workflow) {
      return workflow;
    }

    const eventAgents = new Map<string, { id: string; name: string; role: string | null }>();
    const eventTasks = new Map<
      string,
      { id: string; name: string; description: string; agent_id: string | null }
    >();

    for (const event of timelineQuery.data?.events ?? []) {
      const agentId = eventStringValue(event, ['agent_id', 'agentId']);
      const taskId =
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

    for (const agent of derivedAgents) {
      if (!eventAgents.has(agent.id)) {
        eventAgents.set(agent.id, {
          id: agent.id,
          name: agent.name,
          role: typeof agent.metadata.role === 'string' ? agent.metadata.role : null,
        });
      }
    }
    for (const task of derivedTasks) {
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
      id: run.workflowId ?? workflowIdFromUrl ?? run.id,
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
    timelineQuery.data?.events,
    workflow,
    workflowIdFromUrl,
    workflowLabel,
  ]);
  const timelineGraphRuntimeEvents = useMemo(() => {
    return [
      ...workflowRunToGraphRuntimeEvents(run, timelineGraphWorkflow),
      ...workflowExecutionEventsToGraphRuntimeEvents(
        timelineQuery.data?.events,
        timelineGraphWorkflow
      ),
    ];
    // Use content signatures so equivalent query result objects do not churn React Flow props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timelineEventsPayloadSignature, timelineGraphWorkflow, timelineRunSignature]);

  return (
    <TabsContent id="run-timeline" value="timeline">
      <Card>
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
              <ActivityTimeline
                empty="No timeline events recorded."
                items={orderEventsLatestFirst(timelineQuery.data?.events ?? [])
                  .slice(0, 20)
                  .map((event) => ({
                    id: event.id,
                    title: governanceEventLabel(event.event_type).replace(/[._]/g, ' '),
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
              {workflowQuery.isError ? (
                <ErrorAlert
                  title="Failed to load workflow"
                  message={workflowQuery.error.message}
                  onRetry={() => workflowQuery.refetch()}
                />
              ) : (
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
                    runtimeEvents={timelineGraphRuntimeEvents}
                    hideRuntimeRunFilter
                    className="h-140 min-h-105"
                  />
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </TabsContent>
  );
}
