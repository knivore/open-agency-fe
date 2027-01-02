import { useEffect, useRef } from 'react';
import { MessageSquare, Table2, User, ListChecks } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { Button } from '@/components/library/shadcn/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/library/shadcn/tabs';
import { Badge } from '@/components/library/shadcn/badge';
import { ErrorAlert } from '@/components/agent-app/StatePanels';
import RunBrowserPanel from '@/components/runs/components/RunBrowserPanel';
import type { RunDetailData, RunDetailView, RunDetail } from './runView';
import { runLogEvidenceCount, StructuredRuntimeLogs } from './RunLogs';
import { RunApprovals } from './RunApprovals';
import { EventRowsView, EventStoryView } from './RunEvents';
import { RunTimeline } from './RunTimeline';
import { ArtifactCard } from './RunOutputs';
import { formatDate } from './runValues';

export type EventViewMode = 'story' | 'rows';

export type RunEvidenceTab =
  | 'overview'
  | 'agents'
  | 'tasks'
  | 'approvals'
  | 'logs'
  | 'events'
  | 'timeline'
  | 'artifacts'
  | 'browser';

export function RunEvidenceNavigator({
  pendingApprovals,
  artifacts,
  events,
  logs,
  onSelect,
}: {
  pendingApprovals: number;
  artifacts: number;
  events: number;
  logs: number;
  onSelect: (tab: RunEvidenceTab) => void;
}) {
  const destinations: Array<{ label: string; tab: RunEvidenceTab; count?: number }> = [
    { label: 'Approvals', tab: 'approvals', count: pendingApprovals },
    { label: 'Logs', tab: 'logs', count: logs },
    { label: 'Events', tab: 'events', count: events },
    { label: 'Timeline', tab: 'timeline' },
    { label: 'Artifacts', tab: 'artifacts', count: artifacts },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Execution evidence</CardTitle>
        <CardDescription>
          Jump directly to approvals, runtime activity, graph progress, or generated files.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {destinations.map((destination) => (
          <Button
            key={destination.tab}
            type="button"
            variant={
              destination.tab === 'approvals' && pendingApprovals > 0 ? 'default' : 'outline'
            }
            className="justify-between"
            onClick={() => onSelect(destination.tab)}
          >
            {destination.label}
            {destination.count !== undefined ? (
              <span className="text-xs">
                {destination.tab === 'approvals' && destination.count > 0
                  ? `(${destination.count})`
                  : destination.count}
              </span>
            ) : null}
          </Button>
        ))}
      </CardContent>
    </Card>
  );
}

export type ApprovalActions = {
  handleApprovalDecision: (id: string, action: 'approve' | 'reject') => Promise<void>;
  handleNativeApprovalDecision: (id: string, action: 'approve' | 'reject') => Promise<void>;
};

export function RunEvidence({
  data,
  view,
  runId,
  runDetail,
  evidenceTab,
  setEvidenceTab,
  eventViewMode,
  setEventViewMode,
  handleApprovalDecision,
  handleNativeApprovalDecision,
}: ApprovalActions & {
  data: RunDetailData;
  view: RunDetailView;
  runId: string;
  runDetail: RunDetail;
  evidenceTab: RunEvidenceTab;
  setEvidenceTab: (tab: RunEvidenceTab) => void;
  eventViewMode: EventViewMode;
  setEventViewMode: (mode: EventViewMode) => void;
}) {
  const { eventsQuery, artifactsQuery, logsQuery } = data;
  const { run, executionEvents, pendingApprovalCount } = view;
  const tabStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = tabStrip.current;
    if (!strip) return;
    // A deep link selects a tab without focusing it. Scroll horizontally only,
    // so the event selected in the replay keeps its vertical position.
    const revealTab = () => {
      const tab = strip.querySelector('[role="tab"][aria-selected="true"]');
      if (!tab) return;
      const bounds = strip.getBoundingClientRect();
      const selected = tab.getBoundingClientRect();
      if (selected.left < bounds.left || selected.right > bounds.right) {
        strip.scrollLeft += selected.left - bounds.left - (bounds.width - selected.width) / 2;
      }
    };
    revealTab();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(revealTab);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [evidenceTab]);
  return (
    <Tabs
      id="run-evidence"
      value={evidenceTab}
      onValueChange={(value) => setEvidenceTab(value as RunEvidenceTab)}
    >
      <div className="pb-1">
        <TabsList ref={tabStrip} className="w-full" aria-label="Run evidence sections">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="agents">Agents</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger
            value="approvals"
            aria-label={
              pendingApprovalCount > 0 ? `Approvals, ${pendingApprovalCount} pending` : 'Approvals'
            }
          >
            Approvals
            {pendingApprovalCount > 0 ? (
              <span className="ml-1 text-xs">({pendingApprovalCount})</span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="logs">
            Logs
            <span aria-hidden="true" className="ml-1 text-xs text-(--agency-shell-muted)">
              {runLogEvidenceCount(logsQuery.data)}
            </span>
          </TabsTrigger>
          <TabsTrigger value="events">
            Events
            <span aria-hidden="true" className="ml-1 text-xs text-(--agency-shell-muted)">
              {executionEvents.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="browser">Browser</TabsTrigger>
          <TabsTrigger value="artifacts">
            Artifacts
            <span aria-hidden="true" className="ml-1 text-xs text-(--agency-shell-muted)">
              {artifactsQuery.data?.items.length ?? 0}
            </span>
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="overview">
        <Card>
          <CardHeader>
            <CardTitle>Execution State</CardTitle>
            <CardDescription>
              Backend execution state snapshot and runtime diagnostics.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">Paused: {runDetail.state.paused ? 'Yes' : 'No'}</Badge>
              <Badge variant="outline">Cancelled: {runDetail.state.cancelled ? 'Yes' : 'No'}</Badge>
              {run.container?.exitCode !== null && run.container?.exitCode !== undefined ? (
                <Badge variant="outline">Exit code: {run.container.exitCode}</Badge>
              ) : null}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4">
                <p className="mb-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  Node Outputs
                </p>
                <pre className="overflow-auto whitespace-pre-wrap text-xs text-neutral-600 dark:text-neutral-300">
                  {JSON.stringify(runDetail.state.node_outputs || {}, null, 2)}
                </pre>
              </div>
              <div className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4">
                <p className="mb-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  Runtime Diagnostics
                </p>
                <pre className="overflow-auto whitespace-pre-wrap text-xs text-neutral-600 dark:text-neutral-300">
                  {JSON.stringify(runDetail.runtime?.diagnostics || {}, null, 2)}
                </pre>
              </div>
            </div>
          </CardContent>
        </Card>
      </TabsContent>

      <RunApprovals
        data={data}
        view={view}
        handleApprovalDecision={handleApprovalDecision}
        handleNativeApprovalDecision={handleNativeApprovalDecision}
      />
      <RunPresenceTab kind="agent" workflowQuery={data.workflowQuery} items={view.derivedAgents} />
      <RunPresenceTab kind="task" workflowQuery={data.workflowQuery} items={view.derivedTasks} />
      <TabsContent value="logs">
        <Card>
          <CardHeader>
            <CardTitle>Runtime Logs</CardTitle>
            <CardDescription>
              Container logs<span hidden> from `/executions/{'{id}'}/runtime/logs`.</span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            {logsQuery.isLoading ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Loading logs...</p>
            ) : logsQuery.isError ? (
              <ErrorAlert
                title="Failed to load runtime logs"
                message={logsQuery.error.message}
                onRetry={() => logsQuery.refetch()}
              />
            ) : (
              <StructuredRuntimeLogs logs={logsQuery.data} />
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="events">
        <Card>
          <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
            <div>
              <CardTitle>Run Events</CardTitle>
              <CardDescription>
                Backend event log<span hidden> from `/executions/{'{id}'}/events`.</span>
              </CardDescription>
            </div>
            <div
              className="inline-flex h-9 rounded-md border border-neutral-200 bg-neutral-50 p-1 dark:border-white/10 dark:bg-white/4"
              aria-label="Run events view"
            >
              <Button
                type="button"
                size="sm"
                variant={eventViewMode === 'story' ? 'default' : 'ghost'}
                className="h-7 gap-1.5 px-2"
                aria-pressed={eventViewMode === 'story'}
                onClick={() => setEventViewMode('story')}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Story
              </Button>
              <Button
                type="button"
                size="sm"
                variant={eventViewMode === 'rows' ? 'default' : 'ghost'}
                className="h-7 gap-1.5 px-2"
                aria-pressed={eventViewMode === 'rows'}
                onClick={() => setEventViewMode('rows')}
              >
                <Table2 className="h-3.5 w-3.5" />
                Rows
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {eventsQuery.isLoading ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Loading events...</p>
            ) : eventsQuery.isError ? (
              <ErrorAlert
                title="Failed to load run events"
                message={eventsQuery.error.message}
                onRetry={() => eventsQuery.refetch()}
              />
            ) : (eventsQuery.data?.items ?? []).length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                No run events recorded yet.
              </p>
            ) : eventViewMode === 'rows' ? (
              <EventRowsView events={eventsQuery.data?.items ?? []} />
            ) : (
              <EventStoryView events={eventsQuery.data?.items ?? []} />
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <RunTimeline
        view={view}
        timelineQuery={data.timelineQuery}
        workflowQuery={data.workflowQuery}
      />
      <TabsContent value="browser">
        <RunBrowserPanel runId={runId} />
      </TabsContent>

      <TabsContent value="artifacts">
        <Card>
          <CardHeader>
            <CardTitle>Artifacts</CardTitle>
            <CardDescription>
              Execution artifacts<span hidden> returned by the transformed backend.</span>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {artifactsQuery.isLoading ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Loading artifacts...</p>
            ) : artifactsQuery.isError ? (
              <ErrorAlert
                title="Failed to load artifacts"
                message={artifactsQuery.error.message}
                onRetry={() => artifactsQuery.refetch()}
              />
            ) : (artifactsQuery.data?.items ?? []).length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                No artifacts were reported for this run.
              </p>
            ) : (
              artifactsQuery.data?.items.map((artifact) => (
                <ArtifactCard key={artifact.id} artifact={artifact} />
              ))
            )}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}

function RunPresenceTab({
  kind,
  workflowQuery,
  items,
}: {
  kind: 'agent' | 'task';
  workflowQuery: RunDetailData['workflowQuery'];
  items: RunDetailView['derivedAgents'];
}) {
  const isAgent = kind === 'agent',
    Icon = isAgent ? User : ListChecks,
    field = isAgent ? 'role' : 'agentId';
  return (
    <TabsContent value={isAgent ? 'agents' : 'tasks'}>
      <Card>
        <CardHeader>
          <CardTitle>{isAgent ? 'Agents' : 'Tasks'}</CardTitle>
          <CardDescription>
            {isAgent
              ? 'Derived from workflow definitions, execution events, and current node state.'
              : 'Derived from workflow task definitions, execution events, and current node state.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {workflowQuery.isLoading ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Loading workflow {kind} definitions...
            </p>
          ) : workflowQuery.isError ? (
            <ErrorAlert
              title="Failed to load workflow"
              message={workflowQuery.error.message}
              onRetry={() => workflowQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              No {kind} definitions were available for this run.
            </p>
          ) : (
            <div className={isAgent ? 'grid gap-3 lg:grid-cols-2' : 'space-y-3'}>
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-neutral-200 p-4 dark:border-white/10 dark:bg-white/4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4 text-neutral-500 dark:text-neutral-400" />
                        <p className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                          {item.name}
                        </p>
                      </div>
                      <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                        {item.id}
                      </p>
                    </div>
                    <Badge variant="outline" className="capitalize">
                      {item.status}
                    </Badge>
                  </div>
                  <div
                    className={
                      isAgent
                        ? 'mt-3 space-y-1 text-sm text-neutral-600 dark:text-neutral-300'
                        : 'mt-3 grid gap-2 text-sm text-neutral-600 dark:text-neutral-300 md:grid-cols-2'
                    }
                  >
                    <p>
                      {isAgent ? 'Role: ' : 'Assigned agent: '}
                      {typeof item.metadata[field] === 'string' ? item.metadata[field] : '—'}
                    </p>
                    <p>Last event: {item.lastEventType || '—'}</p>
                    <p>Last seen: {formatDate(item.lastEventAt)}</p>
                    {isAgent ? (
                      <p>Tool count: {String(item.metadata.toolCount ?? 0)}</p>
                    ) : (
                      <>
                        <p>Dependencies: {String(item.metadata.dependencyCount ?? 0)}</p>
                        <p>
                          Approval required: {item.metadata.humanApprovalRequired ? 'Yes' : 'No'}
                        </p>
                        <p>Event count: {String(item.metadata.eventCount ?? 0)}</p>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </TabsContent>
  );
}
