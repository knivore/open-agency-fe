'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Handle, Position } from '@xyflow/react';
import { ArrowUpRight, Sparkles, ArrowRight, ChevronRight, Activity } from 'lucide-react';
import GraphCanvas from '@/modules/react-flow-graph/GraphCanvas';
import type { GraphDocument } from '@/modules/react-flow-graph/types';
import { Button } from '@/components/library/shadcn/button';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import { NativeSelect } from '@/components/library/shadcn/select';
import WorkspaceSearch from '@/components/app-shell/WorkspaceSearch';
import { mainAgentMonitorApi } from '@/lib/api/backend/workflows';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import { cn } from '@/lib/utils';
import type {
  AgentHealthOverview,
  AgentHealthRow,
  AgentHealthPatch,
  MainAgentRuntime,
} from '@/types/workflows';
import { DailyReviewStatus, MonitoringCoverage } from '../MainAgentOperations';
import AgentChangeRequest, { type ChangeTarget, type Propose } from './AgentChangeRequest';
import { Decisions, DecisionPicker, Improvements } from './AgentInvestigation';
import {
  capabilities,
  keys,
  operatingGraph,
  recordedSignals,
  hasPolicy,
  type Capability,
} from './AgentFlow';
import { AgentAutonomy, levels } from './AgentAutonomy';
import { modes, reviewers } from './ReviewConnectivity';
import { ModelManagement, inventoryLabel } from './ModelManagement';
import { AgentNodePolicy, AgentRevisions, policyLabel, Recommendation } from './AgentNodePolicy';
import type { Mode } from './WorkflowInvestigation';

const graph: GraphDocument = operatingGraph(false);
const compactGraph: GraphDocument = operatingGraph(true);
const narrow = '(max-width: 729px)';
function subscribeToWidth(change: () => void) {
  const media = window.matchMedia?.(narrow);
  media?.addEventListener('change', change);
  return () => media?.removeEventListener('change', change);
}

function SettingsLink({ href, children }: { href: string; children: string }) {
  return (
    <Button asChild variant="link" className="h-auto min-h-11 whitespace-normal px-0">
      <Link href={href}>
        {children}
        <ArrowUpRight aria-hidden="true" className="size-4" />
      </Link>
    </Button>
  );
}

const sources: Record<string, string> = {
  task: 'Independent task',
  workflow: 'Workflow step',
  desk: 'Desk chat',
  camera: 'Camera session',
  embedding: 'Embedding request',
  chat: 'Chat response',
  tool: 'Tool call',
  main_workflow: 'Main Workflow',
};

function HealthList({
  agents,
  handoffs,
  propose,
}: {
  agents: AgentHealthRow[];
  handoffs: string[];
  propose: Propose;
}) {
  return (
    <ul className="divide-y divide-border" aria-label="Observed agents">
      {agents.map((agent) => (
        <li key={agent.id} className="py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-foreground wrap-anywhere">{agent.name}</span>
            <span className="capitalize">{agent.status}</span>
          </div>
          {agent.last_issue ? (
            <p className="text-(--agency-warning-text)">
              {sources[agent.last_issue.source] ?? 'Activity'} {agent.last_issue.status} ·{' '}
              {formatRunDateTime(agent.last_issue.at)}
            </p>
          ) : (
            agent.last_seen && (
              <p>
                {sources[agent.source ?? ''] ?? 'Activity'} · {formatRunDateTime(agent.last_seen)}
              </p>
            )
          )}
          <details>
            <summary className="cursor-pointer py-2 text-xs font-medium text-primary">
              Monitoring details
            </summary>
            <p>Observed issues · {agent.issues}</p>
            {agent.last_seen && <p>Latest signal · {formatRunDateTime(agent.last_seen)}</p>}
            {!agent.main && (
              <p>
                Direct handoff · {handoffs.includes(agent.id) ? 'Configured' : 'Not configured'}
              </p>
            )}
            <p className="font-mono text-xs wrap-anywhere">{agent.id}</p>
            <Button
              type="button"
              variant="link"
              className="px-0"
              onClick={() => propose({ name: agent.name + ' (' + agent.id + ')', kind: 'Agent' })}
            >
              Propose change
            </Button>
          </details>
        </li>
      ))}
    </ul>
  );
}

const skillSource = { bundled: 'Built in', local: 'Local library', reviewed: 'Approved procedure' };

const toolFilters = { approval: 'Approval required', read: 'Read only' };
type Inspect = (kind: 'skills' | 'tools', id: string) => void;
function Catalog({
  kind,
  data,
  term,
  inspect,
  propose,
}: {
  kind: 'tools' | 'skills';
  data: AgentHealthOverview;
  term: string;
  inspect: Inspect;
  propose: Propose;
}) {
  const [filter, setFilter] = useState(term);
  const [group, setGroup] = useState('');
  const [limit, setLimit] = useState(25);
  const skills = kind === 'skills';
  const rows = skills ? data.skills : data.tools;
  const search = filter.toLowerCase().trim();
  const matches = rows.filter((item) => {
    if ('source' in item) {
      if (group && item.source !== group) return false;
    } else {
      if (group === 'approval' && !item.requires_approval) return false;
      if (group === 'read' && !item.read_only) return false;
    }
    // A deep link from a trace should find the exact item even if its ID
    // also appears in dozens of other descriptions.
    if (term && term === filter) return ('id' in item ? item.id : item.name) === term;
    return [
      item.name,
      item.description,
      'id' in item ? item.id + ' ' + (item.group ?? '') : skillSource[item.source],
    ]
      .join(' ')
      .toLowerCase()
      .includes(search);
  });
  return (
    <>
      <p>
        {skills
          ? 'Skills guide the agent and grant no permissions. Local entries are verified when used. Workspace procedures stay in their own workspace.'
          : 'Each request can narrow the visible tools or require additional approval.'}
      </p>
      <WorkspaceSearch
        label={'Filter ' + kind}
        value={filter}
        onChange={(value) => {
          setFilter(value);
          setLimit(25);
        }}
      />
      <NativeSelect
        aria-label={skills ? 'Skill source' : 'Tool access'}
        value={group}
        onChange={(event) => {
          setGroup(event.target.value);
          setLimit(25);
        }}
      >
        <option value="">
          All {kind} ({rows.length})
        </option>
        {Object.entries(skills ? skillSource : toolFilters).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </NativeSelect>
      <p role="status" className="text-xs">
        {matches.length
          ? 'Showing ' + Math.min(matches.length, limit) + ' of ' + matches.length
          : 'No matching ' + kind + '.'}
      </p>
      <ul className="divide-y divide-border" aria-label={skills ? 'Skill library' : 'Tool library'}>
        {matches.slice(0, limit).map((item, i) => (
          <li
            key={'id' in item ? item.id : item.source + item.name + i}
            className="py-2 wrap-anywhere"
          >
            <details
              open={!!term && filter === term && ('id' in item ? item.id : item.name) === term}
            >
              <summary className="cursor-pointer py-2 font-medium text-foreground">
                {item.name}
              </summary>
              {'source' in item ? (
                <span className="text-xs">{skillSource[item.source]}</span>
              ) : (
                <>
                  <span className="block font-mono text-xs">{item.id}</span>
                  {item.read_only && <span className="block">Read only</span>}
                  {item.requires_approval && <span className="block">Approval required</span>}
                </>
              )}
              {'id' in item ? (
                <div className="space-y-1 pb-2">
                  <p>Group · {item.group ?? 'Unspecified'}</p>
                  {!item.read_only && <p>May write or take action</p>}
                  {item.dangerous && (
                    <p className="font-medium text-destructive">Sensitive operation</p>
                  )}
                  <p>
                    Code Mode ·{' '}
                    {data.code_mode.available && data.code_mode.tool_ids.includes(item.id)
                      ? 'Eligible after discovery'
                      : 'Unavailable'}
                  </p>
                  {item.skills?.map((skill) => (
                    <Button
                      type="button"
                      key={skill}
                      variant="link"
                      className="h-auto justify-start px-0 text-left whitespace-normal"
                      onClick={() => inspect('skills', skill)}
                    >
                      Skill · {skill} <ArrowRight aria-hidden="true" />
                    </Button>
                  ))}
                </div>
              ) : (
                item.source === 'bundled' &&
                data.tools
                  .filter((tool) => tool.skills?.includes(item.name))
                  .map((tool) => (
                    <Button
                      type="button"
                      key={tool.id}
                      variant="link"
                      className="h-auto justify-start px-0 text-left whitespace-normal"
                      onClick={() => inspect('tools', tool.id)}
                    >
                      Tool · {tool.name}
                      <ArrowRight aria-hidden="true" />
                    </Button>
                  ))
              )}
              <Button
                type="button"
                variant="outline"
                className="my-2"
                onClick={() =>
                  propose({
                    kind: skills ? 'Skill' : 'Tool',
                    name: 'id' in item ? item.id : item.source + ' skill ' + item.name,
                  })
                }
              >
                Propose change
              </Button>
            </details>
            {item.description && <p className="text-xs leading-5">{item.description}</p>}
          </li>
        ))}
      </ul>
      {matches.length > limit && (
        <Button type="button" variant="outline" onClick={() => setLimit(limit + 25)}>
          Show more {kind}
        </Button>
      )}
    </>
  );
}

export default function MainAgentGraph({
  workflowId,
  runtime,
  onEditWorkflow,
  mode,
  onMode,
  stepCanvas,
  workflowRun,
  stepSummary,
  focusSteps,
}: {
  mode: Mode;
  onMode: (mode: Mode) => void;
  stepCanvas: ReactNode;
  stepSummary: string;
  workflowRun: boolean;
  focusSteps: boolean;
  workflowId: string;
  runtime: MainAgentRuntime;
  onEditWorkflow?: () => void;
}) {
  const [selected, select] = useState<Capability>(focusSteps ? 'steps' : 'main');
  const [decision, setDecision] = useState('');
  const design = mode === 'Design';
  const history = mode === 'Run';

  const [term, setTerm] = useState('');
  const [change, setChange] = useState<{ target: ChangeTarget; owner: string } | null>(null);
  const SelectedIcon = capabilities[selected].icon;
  const compact = useSyncExternalStore(
    subscribeToWidth,
    () => window.matchMedia?.(narrow)?.matches ?? false,
    () => false
  );
  const document = compact ? compactGraph : graph;
  const { data: session } = useSession();
  const owner = session?.user?.id;
  const propose: Propose = (target) => {
    if (owner) setChange({ target, owner });
  };
  const client = useQueryClient();
  const queryKey = ['main-agent-health', owner, workflowId] as const;
  const health = useQuery({
    queryKey,
    enabled: Boolean(owner),
    queryFn: () => mainAgentMonitorApi.getHealth(),
    refetchInterval: (query) => {
      const trial = query.state.data?.model_management?.trials;
      if (trial && ['checking', 'downloading', 'comparing'].includes(trial.status)) return 5000;
      const info = query.state.data?.improvements;
      if (info && 'benchmark' in info && info.benchmark?.status === 'working') return 3000;
      if (info && 'latest' in info && info.latest?.status === 'working') return 3000;
      return mode === 'Live' ? 10_000 : 30_000;
    },
    retry: false,
  });
  const save = useMutation({
    mutationFn: (patch: AgentHealthPatch) => mainAgentMonitorApi.updateHealth(patch),
    onMutate: () => client.cancelQueries({ queryKey }),
    onSuccess: (data) => client.setQueryData(queryKey, data),
    onError: () => client.invalidateQueries({ queryKey }),
  });
  const data = health.data?.workflow_id === workflowId && !health.isError ? health.data : undefined;
  const main = data?.agents.find((a) => a.main);
  const others = data?.agents.filter((a) => !a.main) ?? [];
  const independent = others.filter((a) => a.monitored);
  const handoffs = others.filter((a) => data?.handoff_agent_ids.includes(a.id)).map((a) => a.name);
  const waiting = health.isError || !owner || (health.data && !data) ? 'Unavailable' : 'Checking…';
  const codeTools = data?.tools.filter((tool) => data.code_mode.tool_ids.includes(tool.id)) ?? [];
  const config = data?.graph;
  const traces = data?.decisions ?? [];
  const trace = workflowRun
    ? undefined
    : history && decision
      ? traces.find((item) => item.id === decision)
      : traces[0];
  const signals = recordedSignals(trace);
  const settings = history ? trace?.plan?.nodes : config?.nodes;
  const recorded = trace?.plan?.revision;
  const improvements = data?.improvements;
  const review = improvements && 'policy' in improvements ? improvements : undefined;
  const member = (key: 'coder' | 'reviewer') =>
    review
      ? (review.choices.find((a) => a.id === review.policy[key])?.name ??
        (review.policy[key] ? 'Unavailable' : 'Unassigned'))
      : improvements
        ? 'Admin managed'
        : waiting;
  const summary: Record<Capability, string> = {
    autonomy: improvements
      ? levels[improvements.level ?? review?.policy.level ?? 'manual']
      : waiting,
    coder: member('coder'),
    reviewer: member('reviewer'),
    models: data?.model_management
      ? inventoryLabel(data.model_management)
      : data
        ? 'Admin managed'
        : waiting,
    chat: settings?.chat === 'focused' ? 'Focused screen context' : 'Screen context · standard',
    context: runtime.automatic_context
      ? 'After ' +
        Math.min(settings?.context || Infinity, runtime.history_message_threshold) +
        ' messages'
      : 'Summaries off',
    clarify: settings?.clarify ? policyLabel('clarify', settings.clarify) : 'Use judgment',
    steps: stepSummary,
    tools: data ? data.tools.length + ' visible' : waiting,
    skills: data ? data.skills.length + ' in library' : waiting,
    code: data
      ? data.code_mode.available
        ? codeTools.length + ' eligible reads'
        : 'Unavailable'
      : waiting,
    main: main?.name ?? 'Active profile',
    workflows: runtime.monitor_enabled
      ? 'Every ' + runtime.monitor_interval_seconds + ' seconds'
      : 'Monitor off',
    agents: !data
      ? waiting
      : !data.enabled || !data.monitor_agents
        ? 'Monitoring off'
        : independent.length +
          ' monitored · ' +
          independent.filter((a) => a.issues > 0).length +
          ' flagged',
    self: !main
      ? waiting
      : !main.monitored
        ? 'Monitoring off'
        : main.issues
          ? main.issues + ' to review'
          : data?.checked_at
            ? 'No recent issues'
            : 'Awaiting first scan',
    learning: runtime.daily_learning_enabled ? 'Nightly · ' + runtime.review_time : 'Learning off',
  };
  if (review?.policy.connectivity) {
    summary.autonomy += ' · ' + modes[review.policy.connectivity];
    if (review.policy.review_model && review.policy.review_model !== 'assigned')
      summary.reviewer += ' · ' + reviewers[review.policy.review_model];
  }
  if (settings?.tools) summary.tools = settings.tools + ' rounds max';
  if (settings?.code === false) summary.code = 'Disabled in graph';
  if (settings?.skills === false) summary.skills = 'Manual selection';
  if (settings?.agents === false) summary.agents = 'Auto-routing off';
  if (settings?.workflows === false) summary.workflows = 'Launch tool off';
  if (settings?.learning === 'automatic') summary.learning = 'Auto-tuning enabled';
  if (settings?.main && settings.main !== 'balanced')
    summary.main = policyLabel('main', settings.main) + ' replies';
  if (history) {
    for (const key of keys) {
      summary[key] =
        key === 'steps' && workflowRun
          ? stepSummary
          : (signals[key] ??
            (hasPolicy(key) && settings?.[key] != null
              ? policyLabel(key, settings[key])
              : 'No record'));
    }
  } else if (mode === 'Live') Object.assign(summary, signals);
  const self = selected === 'self';
  const setting = self ? 'monitor_self' : 'monitor_agents';
  const controlLabel = self ? 'Monitor the Main Agent' : 'Monitor independent agents';
  function choose(id: Capability, search = '') {
    select(id);
    setTerm(search);
    if (search && !design) onMode('Design');
    if (!save.isPending) save.reset();
  }
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {history ? (
            <span>
              {workflowRun
                ? 'Workflow recording'
                : recorded != null
                  ? 'Recorded revision ' + recorded
                  : 'No recorded settings'}
            </span>
          ) : config && owner && data ? (
            <AgentRevisions
              key={config.profile_id + ':' + config.revision}
              data={data}
              graph={config}
              owner={owner}
            />
          ) : null}
          {design && <span>Changes apply after testing</span>}
          {mode === 'Live' && (
            <span>
              Latest observed turn · {trace ? formatRunDateTime(trace.at) : 'None recorded'}
            </span>
          )}
        </div>
        {data && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Activity aria-hidden="true" className="size-4 text-primary" />
            {!data.enabled
              ? 'Monitor off'
              : data.checked_at
                ? 'Scanned ' + formatRunDateTime(data.checked_at)
                : 'Awaiting first scan'}
          </span>
        )}
      </div>
      {history && !workflowRun && data && (
        <DecisionPicker data={data} selected={decision} select={setDecision} />
      )}
      {mode === 'Improve' && data && owner && review && data.can_edit && (
        <AgentAutonomy
          data={data}
          state={review}
          owner={owner}
          mode="Improve"
          configure={() => {
            choose('autonomy');
            onMode('Design');
          }}
        />
      )}
      {mode === 'Improve' && data && owner && config && (
        <Recommendation data={data} owner={owner} graph={config} />
      )}
      {mode === 'Improve' && data && owner && (
        <Improvements
          data={data}
          runtime={runtime}
          owner={owner}
          propose={propose}
          busy={health.isFetching}
          run={() => void health.refetch()}
        />
      )}
      {change && owner && change.owner === owner && (
        <AgentChangeRequest
          key={owner}
          owner={owner}
          workflowId={workflowId}
          state={data?.can_edit ? review : undefined}
          onDelegated={() => {
            setChange(null);
            onMode('Improve');
          }}
          target={change.target}
          onClose={() => setChange(null)}
        />
      )}
      <>
        <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <GraphCanvas
            key={compact ? 'compact' : 'wide'}
            document={document}
            readOnly
            readOnlyContent={false}
            showControls={!compact}
            showRuntimePanel={false}
            className="h-[42rem] min-w-0 overflow-hidden rounded-2xl border bg-background max-sm:h-[46rem]"
            builtInToolbarActions={false}
            fitViewOptions={{ padding: compact ? 0.04 : 0.16, maxZoom: 1.08 }}
            renderNode={({ node }) => {
              const id = node.id as Capability;
              const { title, icon: Icon } = capabilities[id];
              const active = id === selected;
              const observed =
                (mode === 'Live' || history) && !!(signals[id] || (id === 'steps' && workflowRun));
              const ports = (type: 'source' | 'target') =>
                [
                  ...new Set(
                    document.edges
                      .filter((edge) => edge[type] === id)
                      .map((edge) => (type === 'source' ? edge.sourceHandle : edge.targetHandle))
                  ),
                ].map((side) => (
                  <Handle
                    key={type + side}
                    type={type}
                    id={side}
                    position={Position[side as keyof typeof Position]}
                    isConnectable={false}
                  />
                ));
              return (
                <div className="relative">
                  {ports('target')}
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={title}
                    aria-pressed={active}
                    onClick={() => choose(id)}
                    className={cn(
                      'nodrag relative flex-col items-start gap-2 rounded-2xl border-border shadow-sm hover:border-primary/60 hover:shadow-md',
                      compact
                        ? 'h-[76px] w-[166px] px-2 py-2 text-[13px]'
                        : 'h-[92px] w-[216px] px-4 py-3',
                      id === 'main' &&
                        'border-primary bg-primary text-primary-foreground shadow-md hover:bg-primary',
                      active &&
                        'border-primary ring-2 ring-primary/30 ring-offset-2 ring-offset-background',
                      active && id !== 'main' && 'bg-primary/5',
                      observed && id !== 'main' && 'border-teal-600 bg-teal-500/10'
                    )}
                  >
                    <span
                      className={cn(
                        'flex items-center gap-2 font-semibold',
                        compact && 'gap-1 whitespace-normal text-left leading-4'
                      )}
                    >
                      <span
                        className={cn(
                          'grid shrink-0 place-items-center rounded-lg',
                          compact ? 'size-6' : 'size-8',
                          id === 'main'
                            ? 'bg-primary-foreground/20'
                            : ['workflows', 'learning', 'agents', 'self', 'steps'].includes(id)
                              ? 'bg-teal-500/15 text-teal-800 dark:text-teal-300'
                              : 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                        )}
                      >
                        <Icon aria-hidden="true" className={compact ? 'size-4' : 'size-[18px]'} />
                      </span>
                      {id === 'autonomy' ? 'Autonomy' : title}
                    </span>
                    <span
                      className={cn(
                        'max-w-full truncate text-xs',
                        id === 'main' ? 'text-primary-foreground' : 'text-muted-foreground'
                      )}
                    >
                      {summary[id]}
                    </span>
                    {!compact && (
                      <ChevronRight
                        className="absolute right-3 bottom-3 size-4 opacity-60"
                        aria-hidden="true"
                      />
                    )}
                  </Button>
                  {ports('source')}
                </div>
              );
            }}
          />
          <section
            key={
              mode +
              (['autonomy', 'coder', 'reviewer'].includes(selected) ? 'team' : selected) +
              term
            }
            aria-label="Capability details"
            className="max-h-[42rem] min-w-0 space-y-3 overflow-auto rounded-2xl border bg-background p-4 text-sm leading-6 text-muted-foreground xl:h-[42rem]"
          >
            <div className="xl:hidden">
              <NativeSelect
                aria-label="Inspect capability"
                value={selected}
                onChange={(event) => choose(event.target.value as Capability)}
              >
                {keys.map((id) => (
                  <option key={id} value={id}>
                    {capabilities[id].title}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex items-center gap-3 border-b pb-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <SelectedIcon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-foreground">
                  {capabilities[selected].title}
                </h3>
                {!history && <p className="truncate text-xs">{summary[selected]}</p>}
              </div>
            </div>
            {health.isError && (
              <p role="alert">Agent activity is unavailable. Refresh to check your access.</p>
            )}
            {health.data && health.data.workflow_id !== workflowId && (
              <p role="alert">The Main Workflow changed. Reload this page.</p>
            )}
            {history && (
              <div className="space-y-3">
                {settings && hasPolicy(selected) && settings[selected] != null && (
                  <p>Recorded setting · {policyLabel(selected, settings[selected])}</p>
                )}
                <p>
                  {workflowRun
                    ? 'The step graph below follows the recorded workflow and replay cursor. Chat policy is separate from this run.'
                    : 'Highlighted nodes have evidence from this turn. A configured option alone does not confirm that the agent used it.'}
                </p>
                {trace?.route && (
                  <p>
                    Route · {trace.route.mode?.replaceAll('_', ' ')}
                    {trace.route.shadow ? ' (prediction only)' : ''}
                  </p>
                )}
                {trace &&
                  trace.events.slice(-6).map((e, i) => (
                    <p key={i} className="border-l-2 pl-2 capitalize">
                      {e.kind.replaceAll('_', ' ')}
                      <span className="block text-xs">{formatRunDateTime(e.at)}</span>
                    </p>
                  ))}
              </div>
            )}
            {mode === 'Improve' && (
              <>
                <p>Current node · {capabilities[selected].title}</p>
                <p>
                  Use Design to test an edit to this node. The checks above run against the active
                  configuration.
                </p>
                <Button type="button" variant="outline" onClick={() => onMode('Design')}>
                  Inspect in Design
                </Button>
              </>
            )}
            {!history && mode !== 'Improve' && (
              <>
                {selected === 'models' &&
                  data &&
                  (data.can_edit && data.model_management ? (
                    <ModelManagement
                      key={
                        data.model_management.profile_id +
                        ':' +
                        data.model_management.version +
                        ':' +
                        data.model_management.local_only +
                        ':' +
                        (data.model_management.coverage?.options.map((p) => p.grant).join(',') ??
                          '')
                      }
                      inventory={data.model_management}
                      editable={design}
                      monitored={data.enabled}
                      busy={save.isPending}
                      error={save.isError}
                      completed={
                        save.isSuccess ? save.variables?.model_management?.action : undefined
                      }
                      submit={(model_management) =>
                        save.mutate({ workflow_id: workflowId, model_management })
                      }
                    />
                  ) : (
                    <p>Model management requires administrator access and a compatible backend.</p>
                  ))}
                {['autonomy', 'coder', 'reviewer'].includes(selected) &&
                  data &&
                  owner &&
                  (!data.can_edit ? (
                    <p>Only administrators can configure the review team.</p>
                  ) : review ? (
                    <AgentAutonomy
                      data={data}
                      state={review}
                      owner={owner}
                      mode={mode}
                      configure={() => onMode('Design')}
                      inspect={() => onMode('Improve')}
                    />
                  ) : (
                    <p>Delegated review is unavailable on this backend.</p>
                  ))}
                {design && config && data && owner && hasPolicy(selected) && (
                  <AgentNodePolicy
                    key={config.profile_id + ':' + config.revision}
                    data={data}
                    owner={owner}
                    graph={config}
                    node={selected}
                  />
                )}
                {selected === 'steps' && (
                  <>
                    <p>
                      The workflow graph below shows the tasks, dependencies and approvals for this
                      workflow.
                    </p>
                    {design && onEditWorkflow && (
                      <Button type="button" variant="outline" onClick={onEditWorkflow}>
                        Edit workflow steps
                      </Button>
                    )}
                  </>
                )}
                {selected === 'context' && (
                  <p>
                    History is compacted at a whole turn boundary when the message or token budget
                    is reached. The active request and its receipts stay together.
                  </p>
                )}
                {selected === 'clarify' && (
                  <p>
                    The agent keeps the original request while waiting for a reply. An ambiguous yes
                    to multiple options still needs a choice.
                  </p>
                )}
                {selected === 'main' && (
                  <>
                    {data && (
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            ['tools', data.tools.length, 'Tools'],
                            ['skills', data.skills.length, 'Skills'],
                            ['agents', others.length, 'Agents'],
                          ] as const
                        ).map(([id, count, label]) => (
                          <Button
                            type="button"
                            key={id}
                            variant="secondary"
                            aria-label={'Inspect ' + label.toLowerCase()}
                            className="h-auto flex-col gap-0 rounded-xl px-2 py-2"
                            onClick={() => choose(id)}
                          >
                            <span className="text-lg font-semibold tabular-nums">{count}</span>
                            <span className="text-xs text-muted-foreground">{label}</span>
                          </Button>
                        ))}
                      </div>
                    )}
                    <p>
                      Handles requests, chooses tools and coordinates agents. Select a node to see
                      its activity or adjust its settings.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full justify-between"
                      onClick={() => onMode('Run')}
                    >
                      Trace recent decisions <ArrowRight aria-hidden="true" />
                    </Button>
                    {data?.model && (
                      <div className="wrap-anywhere">
                        <p className="font-medium text-foreground">
                          Default model · {data.model.name}
                        </p>
                        <p>
                          {data.model.provider} · {data.model.model}
                        </p>
                        {data.model.context_window && (
                          <p>{data.model.context_window.toLocaleString()} tokens of context</p>
                        )}
                        <p>
                          Tool calls {data.model.supports_tools ? 'supported' : 'unsupported'} ·
                          Vision {data.model.supports_vision ? 'supported' : 'unsupported'}
                        </p>
                      </div>
                    )}
                    {data && (
                      <div className="wrap-anywhere">
                        <p>Handoffs · {handoffs.join(', ') || 'None configured'}</p>
                        <p>Agent guardrails · {data.guardrail_count}</p>
                      </div>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        propose({
                          kind: 'Agent',
                          name: main ? main.name + ' (' + main.id + ')' : 'Main Agent',
                        })
                      }
                    >
                      <Sparkles aria-hidden="true" />
                      Propose change
                    </Button>
                    <SettingsLink href="/agents">Edit instructions and model</SettingsLink>
                  </>
                )}
                {selected === 'chat' && (
                  <>
                    <p>
                      Voice and text share the conversation. A short reply can answer a
                      clarification and continue your request.
                    </p>
                    <p>
                      {runtime.automatic_context
                        ? 'Older messages are summarized after ' +
                          Math.min(
                            settings?.context || Infinity,
                            runtime.history_message_threshold
                          ) +
                          ' messages or sooner when space runs low. The original chat stays available.'
                        : 'Automatic summaries are off.'}
                    </p>
                    <SettingsLink href="/assistant">Open conversations</SettingsLink>
                  </>
                )}
                {selected === 'tools' && (
                  <>
                    <SettingsLink href="/module-manager">Manage module permissions</SettingsLink>
                    {data && (
                      <Catalog
                        kind="tools"
                        data={data}
                        term={term}
                        inspect={choose}
                        propose={propose}
                      />
                    )}
                  </>
                )}
                {selected === 'skills' && data && (
                  <>
                    <SettingsLink href="/persona">Manage procedure packages</SettingsLink>
                    <Catalog
                      kind="skills"
                      data={data}
                      term={term}
                      inspect={choose}
                      propose={propose}
                    />
                  </>
                )}
                {selected === 'code' && data && (
                  <>
                    <p>
                      Code Mode uses a sandbox to combine approved types of record reads in one
                      reply. It cannot run terminal commands or change records.
                    </p>
                    {data.code_mode.available ? (
                      <>
                        <p className="font-medium text-foreground">Eligible after discovery</p>
                        <ul
                          className="divide-y divide-border"
                          aria-label="Eligible Code Mode operations"
                        >
                          {codeTools.map((tool) => (
                            <li className="py-2 wrap-anywhere" key={tool.id}>
                              <Button
                                type="button"
                                variant="link"
                                className="px-0"
                                onClick={() => choose('tools', tool.id)}
                              >
                                {tool.name}
                                <ArrowRight aria-hidden="true" />
                              </Button>
                              <span className="block font-mono text-xs">{tool.id}</span>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p>
                        Code Mode is unavailable for this configuration. It requires the sandbox, a
                        tool-capable model and eligible reads.
                      </p>
                    )}
                  </>
                )}
                {selected === 'workflows' && (
                  <>
                    <p>
                      Checks active and recently finished workflows. Each workflow controls its own
                      visibility, exclusions and review policy.
                    </p>
                    {runtime.monitor_enabled ? (
                      <MonitoringCoverage propose={propose} />
                    ) : (
                      <p>Workflow monitoring is off.</p>
                    )}
                    <SettingsLink href="/operations/main-agent-monitor">
                      Findings and approvals
                    </SettingsLink>
                    {onEditWorkflow && (
                      <Button type="button" variant="outline" onClick={onEditWorkflow}>
                        Edit workflow settings
                      </Button>
                    )}
                  </>
                )}
                {(self || selected === 'agents') && (
                  <>
                    <p>
                      {self
                        ? 'Checks chat, tool and Main Workflow failures. A successful call can still answer the wrong question. Your corrections help the nightly reviewer catch those cases.'
                        : 'Includes independent tasks, supervised workflow steps, desk chats, camera connections and embedding requests. Idle means no recent activity was observed.'}
                    </p>
                    {data && (
                      <>
                        {data.can_edit && design ? (
                          <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium text-foreground">
                            <Checkbox
                              checked={data[setting]}
                              aria-label={controlLabel}
                              disabled={save.isPending || !data.enabled}
                              onCheckedChange={(checked) =>
                                save.mutate({
                                  workflow_id: workflowId,
                                  [setting]: checked === true,
                                })
                              }
                            />
                            {controlLabel}
                          </label>
                        ) : (
                          <p>
                            {design
                              ? 'Only administrators can change monitoring settings.'
                              : 'Use Design to change monitoring settings.'}
                          </p>
                        )}
                        {!data.enabled && <p>The background monitor is off.</p>}
                        {save.isPending && <p role="status">Saving…</p>}
                        {save.isSuccess && <p role="status">Monitoring settings saved.</p>}
                        {save.isError && <p role="alert">Could not save monitoring settings.</p>}
                        <HealthList
                          agents={self ? data.agents.filter((a) => a.main) : others}
                          handoffs={data.handoff_agent_ids}
                          propose={propose}
                        />
                        <p>
                          Latest activity and issues over {Math.round(data.lookback_seconds / 3600)}{' '}
                          hours. Desk, camera and embedding signals reset on restart.
                        </p>
                      </>
                    )}
                    {self ? (
                      <SettingsLink href="/operations/memory">
                        Review suggested improvements
                      </SettingsLink>
                    ) : (
                      <SettingsLink href="/agents">Manage agents</SettingsLink>
                    )}
                  </>
                )}
                {selected === 'learning' && (
                  <>
                    {runtime.daily_learning_enabled ? (
                      <>
                        <p>
                          Starts at {runtime.review_time} ({runtime.timezone}) when idle. Reviews
                          your corrections and recorded outcomes. You decide which proposed changes
                          to adopt.
                        </p>
                        {owner && <DailyReviewStatus ownerId={owner} />}
                      </>
                    ) : (
                      <p>Daily learning is off.</p>
                    )}
                    <SettingsLink href="/operations/memory">
                      Review suggestions and daily activity
                    </SettingsLink>
                  </>
                )}
                {['chat', 'code', 'self', 'learning'].includes(selected) && (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => onMode('Improve')}>
                      Review checks
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => propose({ kind: 'Code', name: capabilities[selected].title })}
                    >
                      Propose change
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
        {history && !workflowRun && data && (
          <Decisions
            data={data}
            selected={decision}
            propose={propose}
            inspect={(id) => choose('tools', id)}
          />
        )}
        {(workflowRun || (!history && selected === 'steps')) && (
          <section className="min-w-0 space-y-2" aria-label="Executable workflow steps">
            <h3 className="text-base font-semibold">Workflow steps</h3>
            {stepCanvas}
          </section>
        )}
      </>
    </div>
  );
}
