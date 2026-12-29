'use client';

import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { workflowsApi } from '@/lib/api/backend/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import WorkspaceToolbar from '@/components/app-shell/WorkspaceToolbar';
import WorkspaceMetrics from '@/components/app-shell/WorkspaceMetrics';
import { RefreshCw } from 'lucide-react';
import { NativeSelect } from '@/components/library/shadcn/select';
import PageHeader from '@/components/app-shell/PageHeader';
import { useRegisterAssistantPageContext } from '@/components/assistant/AssistantPageContext';
import {
  RunsEmptyCard,
  RunsErrorAlert,
  RunsLoadingCard,
} from '@/components/runs/components/RunsState';
import RunSessionsTable from '@/components/runs/components/RunSessionsTable';
import RunsSavedViews from '@/components/runs/components/RunsSavedViews';
import {
  type RunsStatusFilter,
  useRunsWorkspace,
} from '@/components/runs/hooks/useRunsWorkspace';
import { formatRunStatus } from '@/lib/runs/runPresentation';

export default function RunsWorkspace() {
  const { data: session } = useSession();
  const workflowsQuery = useQuery({
    queryKey: [...queryKeys.backendWorkflowList(), session?.user.id],
    queryFn: () => workflowsApi.listWorkflows(),
    staleTime: 15000,
    refetchInterval: 15000,
  });
  const allWorkflowDefinitions = useMemo(
    () => workflowsQuery.data?.items ?? [],
    [workflowsQuery.data]
  );
  const workflowNamesById = useMemo(
    () =>
      new Map(
        allWorkflowDefinitions.map((workflow) => [workflow.id, workflow.name])
      ),
    [allWorkflowDefinitions]
  );
  const {
    runsQuery,
    runs,
    filteredRuns: baseFilteredRuns,
    activeCount,
    waitingCount,
    failedCount,
    runtimeCount,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    statusFilters,
  } = useRunsWorkspace({ workflowNamesById });
  const searchParams = useSearchParams();
  const [workflowFilter, setWorkflowFilter] = useState(
    () => searchParams.get('workflowId') || 'all'
  );
  const [dateFilter, setDateFilter] = useState('all');
  const filteredRuns = useMemo(() => {
    const cutoff =
      dateFilter === 'all'
        ? 0
        : runsQuery.dataUpdatedAt - Number(dateFilter) * 86_400_000;
    return baseFilteredRuns.filter(
      (run) =>
        (workflowFilter === 'all' || run.workflowId === workflowFilter) &&
        (!cutoff || Date.parse(run.startedAt || run.createdAt || '') >= cutoff)
    );
  }, [baseFilteredRuns, workflowFilter, dateFilter, runsQuery.dataUpdatedAt]);
  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setWorkflowFilter('all');
    setDateFilter('all');
  };
  const focusedRun = filteredRuns[0] ?? runs[0] ?? null;
  const focusedRunId = focusedRun?.id ?? null;
  const focusedWorkflowId = focusedRun?.workflowId ?? null;
  const focusedWorkflowName = focusedWorkflowId
    ? (workflowNamesById.get(focusedWorkflowId) ?? focusedWorkflowId)
    : null;
  const hasActiveFilters =
    search.trim().length > 0 ||
    statusFilter !== 'all' ||
    workflowFilter !== 'all' ||
    dateFilter !== 'all';
  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    runs.forEach((run) =>
      counts.set(run.status, (counts.get(run.status) ?? 0) + 1)
    );
    counts.set('active', activeCount);
    counts.set('waiting', waitingCount);
    return counts;
  }, [activeCount, runs, waitingCount]);
  const assistantPageContext = useMemo(() => {
    return {
      surface: 'runs.list' as const,
      title: 'Runs',
      description:
        'Execution runs, statuses, approvals, and runtime observability.',
      entities: [
        focusedRun
          ? {
              type: 'run',
              id: focusedRun.id,
              name: focusedWorkflowName
                ? `${focusedWorkflowName} run`
                : `Run ${focusedRun.id}`,
            }
          : null,
        focusedWorkflowId
          ? {
              type: 'workflow',
              id: focusedWorkflowId,
              name: focusedWorkflowName,
            }
          : null,
      ].filter(Boolean) as Array<{
        type: string;
        id: string;
        name?: string | null;
      }>,
      selection: {
        runId: focusedRun?.id ?? null,
        workflowId: focusedWorkflowId,
        mode: 'list',
      },
      summary: {
        totalRuns: runs.length,
        filteredRuns: filteredRuns.length,
        activeCount,
        waitingCount,
        failedCount,
        runtimeCount,
        statusFilter,
        search,
      },
      allowedActions: [
        ...(focusedRunId ? ['run.inspect'] : []),
        ...(focusedWorkflowId ? ['workflow.inspect', 'workflow.run'] : []),
      ],
    };
  }, [
    activeCount,
    failedCount,
    filteredRuns.length,
    focusedRun,
    focusedRunId,
    focusedWorkflowId,
    focusedWorkflowName,
    runtimeCount,
    runs.length,
    search,
    statusFilter,
    waitingCount,
  ]);
  useRegisterAssistantPageContext(assistantPageContext);

  if (runsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <RunsLoadingCard title="Runs" description="Loading workflow runs…" />
      </div>
    );
  }

  if (runsQuery.isError) {
    return (
      <div className="space-y-6">
        <RunsErrorAlert
          title="Failed to load runs"
          message={runsQuery.error.message}
          onRetry={() => runsQuery.refetch()}
        />
      </div>
    );
  }

  if (runs.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          tone="run"
          title="Runs"
          description="Follow live execution, approvals, failures, and completed workflow runs."
          actions={
            <Button
              type="button"
              variant="outline"
              onClick={() => runsQuery.refetch()}
              disabled={runsQuery.isFetching}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${runsQuery.isFetching ? 'animate-spin' : ''}`}
              />
              Refresh
            </Button>
          }
        />

        <RunsEmptyCard
          title="No runs found"
          description="The canonical executions route returned no runs."
          actionLabel="Refresh"
          onAction={() => runsQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        tone="run"
        title="Runs"
        description="Follow live execution, approvals, failures, and completed workflow runs."
        meta={
          <>
            <Badge variant="outline">{runs.length} total</Badge>
            {statusFilter !== 'all' ? (
              <Badge variant="secondary">
                Filtered: {formatRunStatus(statusFilter)}
              </Badge>
            ) : null}
          </>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => runsQuery.refetch()}
            disabled={runsQuery.isFetching}
          >
            <RefreshCw
              className={`mr-2 h-4 w-4 ${runsQuery.isFetching ? 'animate-spin' : ''}`}
            />
            Refresh
          </Button>
        }
      />

      <WorkspaceMetrics
        label="Run health summary"
        items={[
          {
            label: 'Active',
            value: activeCount,
            description: 'Executing or queued',
            selected: statusFilter === 'active',
            onSelect: () =>
              setStatusFilter(statusFilter === 'active' ? 'all' : 'active'),
          },
          {
            label: 'Waiting',
            value: waitingCount,
            description: 'Approval, input, or event',
            selected: statusFilter === 'waiting',
            onSelect: () =>
              setStatusFilter(statusFilter === 'waiting' ? 'all' : 'waiting'),
          },
          {
            label: 'Failed',
            value: failedCount,
            description: 'Inspect retained evidence',
            selected: statusFilter === 'failed',
            onSelect: () =>
              setStatusFilter(statusFilter === 'failed' ? 'all' : 'failed'),
          },
          {
            label: 'Runtimes',
            value: runtimeCount,
            description: 'Distinct adapters in use',
          },
        ]}
      />

      <div className="space-y-4">
        <WorkspaceToolbar
          label="Filter execution runs"
          search={{
            label: 'Search runs',
            placeholder: 'Search runs',
            value: search,
            onChange: setSearch,
          }}
          summary={`${filteredRuns.length} of ${runs.length} runs`}
          onReset={hasActiveFilters ? clearFilters : undefined}
        >
          <NativeSelect
            aria-label="Filter runs by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as RunsStatusFilter)
            }
            className="w-full sm:w-48"
          >
            {statusFilters.map((filter) => (
              <option key={filter} value={filter}>
                {filter === 'all'
                  ? `All statuses (${runs.length})`
                  : `${formatRunStatus(filter)} (${statusCounts.get(filter) ?? 0})`}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Filter runs by workflow"
            value={workflowFilter}
            onChange={(event) => setWorkflowFilter(event.target.value)}
            className="w-full sm:w-56"
          >
            <option value="all">All workflows</option>
            {[
              ...new Set([
                ...allWorkflowDefinitions.map((workflow) => workflow.id),
                ...runs.flatMap((run) =>
                  run.workflowId ? [run.workflowId] : []
                ),
                ...(workflowFilter !== 'all' ? [workflowFilter] : []),
              ]),
            ].map((id) => (
              <option key={id} value={id}>
                {workflowNamesById.get(id) || id}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Filter runs by date"
            value={dateFilter}
            onChange={(event) => setDateFilter(event.target.value)}
            className="w-full sm:w-40"
          >
            <option value="all">All dates</option>
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </NativeSelect>
          <RunsSavedViews
            search={search}
            status={statusFilter}
            workflowId={workflowFilter}
            dateRange={dateFilter}
            workflowLabel={workflowNamesById.get(workflowFilter)}
            onApply={(view) => {
              setSearch(view.search);
              setStatusFilter(view.status);
              setWorkflowFilter(view.workflowId || 'all');
              setDateFilter(view.dateRange || 'all');
            }}
          />
        </WorkspaceToolbar>

        {filteredRuns.length === 0 ? (
          <RunsEmptyCard
            title="No matching runs"
            description="Adjust the search, workflow, status, or date filters to see more execution records."
            actionLabel="Clear filters"
            onAction={() => {
              clearFilters();
            }}
          />
        ) : (
          <RunSessionsTable
            runs={filteredRuns}
            workflowNamesById={workflowNamesById}
          />
        )}
      </div>
    </div>
  );
}
