import type { MouseEvent, ReactNode } from 'react';
import { Position, Handle } from '@xyflow/react';
import { Trash2, ShieldCheck, Route, Play, RotateCcw, X } from 'lucide-react';
import type { GraphNodeRendererProps } from '@/modules/react-flow-graph/GraphCanvas';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import { Badge } from '@/components/library/shadcn/badge';
import { cn } from '@/lib/utils';
import type { WorkflowGraphDensity } from './graphPreferences';
import type { WorkflowGraphNodeRuntimeControl, WorkflowGraphRuntimeControls } from './types';
import { nodeTone, runtimeStatusClassName } from './runtimeStatus';
import { readDataNumber, readDataString, readDataBoolean, readDataStringArray } from './graphData';
import { useCapabilitySummary } from './WorkflowCapabilities';
import {
  nodeFacts,
  nodeToolSummary,
  connectorColorForNode,
  runtimeEventTypeLabel,
} from './nodeDetails';
import { contextBadgeClassName } from './governance';
import { shortRuntimeRunId } from './runtimeValues';
import { runtimePayloadSummary } from './runtimePayload';

function stopHandleClickPropagation(event: MouseEvent<HTMLDivElement>) {
  event.stopPropagation();
}

export function WorkflowGraphNodeCard({
  node,
  selected,
  readOnly,
  density,
  runtimeEvent,
  runtimeEventIsCurrent = false,
  validationIssues,
  onRemove,
  runtimeControl,
  runtimeControls,
  relationshipHighlighted = false,
}: GraphNodeRendererProps & {
  density: WorkflowGraphDensity;
  runtimeControl?: WorkflowGraphNodeRuntimeControl | null;
  runtimeControls?: WorkflowGraphRuntimeControls;
  relationshipHighlighted?: boolean;
}) {
  const isCompact = density === 'clean' && !selected && !relationshipHighlighted;
  const tone = nodeTone(node.type);
  const runtimeClassName = runtimeStatusClassName(node.status);
  const dependencyCount = readDataNumber(node, 'dependencyCount');
  const conditionalDependencyCount = readDataNumber(node, 'conditionalDependencyCount');
  const successDependencyCount = readDataNumber(node, 'successDependencyCount');
  const failureDependencyCount = readDataNumber(node, 'failureDependencyCount');
  const downstreamCount = readDataNumber(node, 'downstreamCount');
  const facts = nodeFacts(node);
  const isTool = node.type === workflowGraphNodeTypes.tool;
  const capabilities = useCapabilitySummary({
    agentId:
      isTool || node.type === workflowGraphNodeTypes.agent ? readDataString(node, 'agentId') : null,
    toolIds: isTool ? readDataStringArray(node, 'toolIds') : undefined,
  });
  if (capabilities) facts.unshift(capabilities);
  const toolSummary = nodeToolSummary(node);
  const hasValidationErrors = validationIssues.some((issue) => issue.severity === 'error');
  const hasValidationWarnings = validationIssues.some((issue) => issue.severity === 'warning');
  const shouldShowDescription = Boolean(node.description && node.description !== toolSummary);
  const showTypeBadge = node.label.trim().toLowerCase() !== tone.badge.trim().toLowerCase();
  const taskBadges =
    node.type === workflowGraphNodeTypes.task
      ? [
          dependencyCount > 0
            ? `${dependencyCount} ${isCompact ? 'prerequisite' : 'dep'}${dependencyCount === 1 ? '' : 's'}`
            : null,
          downstreamCount > 0
            ? `${downstreamCount} next${isCompact ? (downstreamCount === 1 ? ' step' : ' steps') : ''}`
            : null,
          conditionalDependencyCount > 0 ? `${conditionalDependencyCount} conditional` : null,
          successDependencyCount > 0 ? `${successDependencyCount} success` : null,
          failureDependencyCount > 0 ? `${failureDependencyCount} failure` : null,
        ].filter((badge): badge is string => Boolean(badge))
      : [];
  const visibleFactLimit = isCompact
    ? 2
    : node.type === workflowGraphNodeTypes.task
      ? 6
      : node.type === workflowGraphNodeTypes.tool
        ? 5
        : 3;
  const visibleFacts = facts.slice(0, visibleFactLimit);
  const compactFallbackFact =
    !shouldShowDescription && node.type !== workflowGraphNodeTypes.tool ? visibleFacts[0] : null;
  const compactSupportingFacts = isCompact ? visibleFacts.slice(compactFallbackFact ? 1 : 0) : [];
  const hiddenFactCount = Math.max(0, facts.length - visibleFacts.length);
  const visibleTaskBadges = taskBadges.slice(0, isCompact ? 2 : 3);
  const hiddenTaskBadgeCount = Math.max(0, taskBadges.length - visibleTaskBadges.length);
  const monitoringPolicyLabel = readDataString(node, 'monitoringPolicyLabel');
  const monitoringPolicyState = readDataString(node, 'monitoringPolicyState');
  const pendingSupervisorRequestCount = readDataNumber(node, 'pendingSupervisorRequestCount');
  const appliedSupervisorSteeringCount = readDataNumber(node, 'appliedSupervisorSteeringCount');
  const governanceTokenLabel = readDataString(node, 'governanceTokenLabel');
  const governanceContextStatus = readDataString(node, 'governanceContextStatus');
  const runtimeFailureCount = readDataNumber(node, 'runtimeFailureCount');
  const runtimeFailureClusterCount = readDataNumber(node, 'runtimeFailureClusterCount');
  const runtimeRepeatedFailureLabel = readDataString(node, 'runtimeRepeatedFailureLabel');
  const runtimeStepCount = readDataNumber(node, 'runtimeStepCount');
  const runtimeToolCallCount = readDataNumber(node, 'runtimeToolCallCount');
  const runtimeBlockedToolCount = readDataNumber(node, 'runtimeBlockedToolCount');
  const runtimeMissingCredentialCount = readDataNumber(node, 'runtimeMissingCredentialCount');
  const runtimeMemoryContextCount = readDataNumber(node, 'runtimeMemoryContextCount');
  const runtimeStaleMemoryCount = readDataNumber(node, 'runtimeStaleMemoryCount');
  const runtimeMissingMemoryCount = readDataNumber(node, 'runtimeMissingMemoryCount');
  const runtimeMemoryAuthCount = readDataNumber(node, 'runtimeMemoryAuthCount');
  const runtimeMemoryPermissionCount = readDataNumber(node, 'runtimeMemoryPermissionCount');
  const runtimeAverageDurationLabel = readDataString(node, 'runtimeAverageDurationLabel');
  const runtimeLatestFailureSummary = readDataString(node, 'runtimeLatestFailureSummary');
  const runtimeLatestStepSummary = readDataString(node, 'runtimeLatestStepSummary');
  const runtimeLatestBlockedToolSummary = readDataString(node, 'runtimeLatestBlockedToolSummary');
  const runtimeLatestMissingCredentialSummary = readDataString(
    node,
    'runtimeLatestMissingCredentialSummary'
  );
  const runtimeLatestMemoryContextSummary = readDataString(
    node,
    'runtimeLatestMemoryContextSummary'
  );
  const runtimeLatestStaleMemorySummary = readDataString(node, 'runtimeLatestStaleMemorySummary');
  const runtimeLatestMissingMemorySummary = readDataString(
    node,
    'runtimeLatestMissingMemorySummary'
  );
  const runtimeLatestMemoryAuthSummary = readDataString(node, 'runtimeLatestMemoryAuthSummary');
  const runtimeLatestMemoryPermissionSummary = readDataString(
    node,
    'runtimeLatestMemoryPermissionSummary'
  );
  const approvalTaskLabel =
    node.type === workflowGraphNodeTypes.approval
      ? (readDataString(node, 'taskName') ?? readDataString(node, 'taskId'))
      : null;
  const humanApprovalRequired =
    node.type === workflowGraphNodeTypes.task
      ? readDataBoolean(node, 'humanApprovalRequired')
      : false;
  const approvalRelationshipCue =
    node.type === workflowGraphNodeTypes.approval && approvalTaskLabel
      ? {
          label: 'Approval for',
          value: approvalTaskLabel,
          className:
            'border-sky-200 bg-sky-50/90 text-sky-950 dark:border-sky-300/25 dark:bg-sky-400/10 dark:text-sky-100',
          iconClassName: 'text-sky-600 dark:text-sky-200',
        }
      : humanApprovalRequired
        ? {
            label: 'Approval gate',
            value: 'Required before downstream work',
            className:
              'border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-300/25 dark:bg-amber-400/10 dark:text-amber-100',
            iconClassName: 'text-amber-600 dark:text-amber-200',
          }
        : null;
  const personaVersionStatus = readDataString(node, 'personaVersionStatus');
  const personaSlug = readDataString(node, 'personaSlug');
  const isRuntimeControlPending = Boolean(runtimeControls?.isPending);
  const runtimeControlTaskId = runtimeControl?.taskId ?? null;
  const runtimeControlToolId = runtimeControl?.toolId ?? null;
  const steeringTaskId =
    node.type === workflowGraphNodeTypes.task ? readDataString(node, 'taskId') : null;
  const steeringAgentId =
    node.type === workflowGraphNodeTypes.agent ? readDataString(node, 'agentId') : null;
  const canRequestSteering = Boolean(
    runtimeControls?.canRequestSteering &&
    runtimeControls.onRequestSteering &&
    (steeringTaskId || steeringAgentId)
  );
  const showInputConnector = true;
  const showOutputConnector = node.type !== workflowGraphNodeTypes.approval;
  const inputConnectorPosition =
    node.type === workflowGraphNodeTypes.agent ? Position.Top : Position.Left;
  const outputConnectorPosition =
    node.type === workflowGraphNodeTypes.tool ? Position.Bottom : Position.Right;
  const monitoringPolicyClassName =
    monitoringPolicyState === 'excluded'
      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-300/30 dark:bg-amber-500/12 dark:text-amber-100'
      : monitoringPolicyState === 'off'
        ? 'border-neutral-200 bg-neutral-50 text-neutral-600 dark:border-white/10 dark:bg-white/6 dark:text-slate-300'
        : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-300/30 dark:bg-emerald-500/12 dark:text-emerald-100';
  type HeaderBadge = { key: string; node: ReactNode };
  const headerBadgeItems: Array<HeaderBadge | null> = [
    showTypeBadge
      ? {
          key: 'type',
          node: (
            <Badge variant="outline" className={cn('shrink-0', tone.badgeClassName)}>
              {tone.badge}
            </Badge>
          ),
        }
      : null,
    node.status
      ? {
          key: 'status',
          node: (
            <Badge variant="outline" className="shrink-0 capitalize">
              {node.status}
            </Badge>
          ),
        }
      : null,
    personaSlug
      ? {
          key: 'persona',
          node: (
            <Badge
              variant="outline"
              className={cn(
                'shrink-0',
                personaVersionStatus === 'outdated'
                  ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-300/30 dark:bg-amber-500/12 dark:text-amber-100'
                  : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-300/30 dark:bg-sky-500/12 dark:text-sky-100'
              )}
              title={
                personaVersionStatus === 'outdated'
                  ? 'This workflow agent is pinned to an older persona version.'
                  : 'This workflow agent was materialized from a persona.'
              }
            >
              @{personaSlug}
            </Badge>
          ),
        }
      : null,
    monitoringPolicyLabel
      ? {
          key: 'monitoring',
          node: (
            <Badge variant="outline" className={cn('shrink-0', monitoringPolicyClassName)}>
              {monitoringPolicyLabel}
            </Badge>
          ),
        }
      : null,
    pendingSupervisorRequestCount > 0
      ? {
          key: 'pending-steer',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-300/30 dark:bg-amber-500/12 dark:text-amber-100"
            >
              {pendingSupervisorRequestCount} steer
            </Badge>
          ),
        }
      : null,
    appliedSupervisorSteeringCount > 0
      ? {
          key: 'applied-steer',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-300/30 dark:bg-sky-500/12 dark:text-sky-100"
            >
              {appliedSupervisorSteeringCount} applied
            </Badge>
          ),
        }
      : null,
    governanceTokenLabel
      ? {
          key: 'tokens',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-300/30 dark:bg-blue-500/12 dark:text-blue-100"
              title="Observed token usage"
            >
              {governanceTokenLabel} tok
            </Badge>
          ),
        }
      : null,
    governanceContextStatus
      ? {
          key: 'context',
          node: (
            <Badge
              variant="outline"
              className={cn('shrink-0', contextBadgeClassName(governanceContextStatus))}
              title="Latest observed context health"
            >
              ctx {governanceContextStatus}
            </Badge>
          ),
        }
      : null,
    runtimeFailureCount > 0
      ? {
          key: 'runtime-failures',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-red-300 bg-red-50 text-red-800 dark:border-red-300/30 dark:bg-red-500/12 dark:text-red-100"
              title="Runtime failures observed on this node"
            >
              {runtimeFailureCount} failure{runtimeFailureCount === 1 ? '' : 's'}
            </Badge>
          ),
        }
      : null,
    runtimeFailureClusterCount > 1
      ? {
          key: 'failure-groups',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-300/30 dark:bg-rose-500/12 dark:text-rose-100"
              title="Distinct runtime failure groups observed on this node"
            >
              {runtimeFailureClusterCount} failure groups
            </Badge>
          ),
        }
      : null,
    runtimeStepCount > 0
      ? {
          key: 'runtime-steps',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-300/30 dark:bg-violet-500/12 dark:text-violet-100"
              title="Agent execution steps observed for this node"
            >
              {runtimeStepCount} step{runtimeStepCount === 1 ? '' : 's'}
            </Badge>
          ),
        }
      : null,
    runtimeToolCallCount > 0
      ? {
          key: 'tool-calls',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-300/30 dark:bg-orange-500/12 dark:text-orange-100"
              title="Tool calls observed for this node"
            >
              {runtimeToolCallCount} tool call{runtimeToolCallCount === 1 ? '' : 's'}
            </Badge>
          ),
        }
      : null,
    runtimeBlockedToolCount > 0
      ? {
          key: 'blocked-tools',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-300/30 dark:bg-amber-500/12 dark:text-amber-100"
              title="Blocked tool activity observed for this node"
            >
              {runtimeBlockedToolCount} blocked
            </Badge>
          ),
        }
      : null,
    runtimeMissingCredentialCount > 0
      ? {
          key: 'missing-credentials',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-red-300 bg-red-50 text-red-800 dark:border-red-300/30 dark:bg-red-500/12 dark:text-red-100"
              title="Tool activity blocked by missing credentials"
            >
              {runtimeMissingCredentialCount} credential
            </Badge>
          ),
        }
      : null,
    runtimeMemoryContextCount > 0
      ? {
          key: 'memory-context',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-300/30 dark:bg-cyan-500/12 dark:text-cyan-100"
              title="Runtime context retrieval observed for this memory"
            >
              {runtimeMemoryContextCount} context
            </Badge>
          ),
        }
      : null,
    runtimeStaleMemoryCount > 0
      ? {
          key: 'stale-memory',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-300/30 dark:bg-amber-500/12 dark:text-amber-100"
              title="Runtime stale memory warnings observed for this memory"
            >
              {runtimeStaleMemoryCount} stale
            </Badge>
          ),
        }
      : null,
    runtimeMissingMemoryCount > 0
      ? {
          key: 'missing-memory',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-red-300 bg-red-50 text-red-800 dark:border-red-300/30 dark:bg-red-500/12 dark:text-red-100"
              title="Runtime missing memory warnings observed for this memory"
            >
              {runtimeMissingMemoryCount} missing
            </Badge>
          ),
        }
      : null,
    runtimeMemoryAuthCount > 0
      ? {
          key: 'memory-auth',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-red-300 bg-red-50 text-red-800 dark:border-red-300/30 dark:bg-red-500/12 dark:text-red-100"
              title="Runtime memory authentication warnings observed for this memory"
            >
              {runtimeMemoryAuthCount} auth
            </Badge>
          ),
        }
      : null,
    runtimeMemoryPermissionCount > 0
      ? {
          key: 'memory-permission',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-300/30 dark:bg-rose-500/12 dark:text-rose-100"
              title="Runtime memory permission warnings observed for this memory"
            >
              {runtimeMemoryPermissionCount} permission
            </Badge>
          ),
        }
      : null,
    runtimeAverageDurationLabel
      ? {
          key: 'avg-duration',
          node: (
            <Badge
              variant="outline"
              className="shrink-0 border-neutral-200 bg-neutral-50 text-neutral-700 dark:border-white/10 dark:bg-white/6 dark:text-slate-200"
              title="Average runtime duration observed for this node"
            >
              avg {runtimeAverageDurationLabel}
            </Badge>
          ),
        }
      : null,
  ];
  const headerBadges = headerBadgeItems.filter((badge): badge is HeaderBadge => Boolean(badge));
  const visibleHeaderBadges = headerBadges.slice(0, isCompact ? 1 : 3);
  const hiddenHeaderBadgeCount = Math.max(0, headerBadges.length - visibleHeaderBadges.length);

  return (
    <div
      className={cn(
        'workflow-graph-node-card relative cursor-grab select-none overflow-visible border bg-white text-sm shadow-sm active:cursor-grabbing dark:bg-slate-950 dark:shadow-[0_22px_52px_rgba(2,8,23,0.58)]',
        isCompact
          ? 'w-[20rem] max-w-[calc(100vw-4rem)] rounded-xl px-3.5 py-3 shadow-sm dark:bg-(--agency-surface-raised) dark:shadow-md'
          : cn(
              density === 'detailed' ? 'w-[28rem]' : 'w-[24rem]',
              'max-w-[calc(100vw-4rem)] rounded-2xl px-4 py-4'
            ),
        selected
          ? 'border-neutral-900 ring-2 ring-neutral-200 dark:border-slate-100 dark:ring-slate-300/20'
          : hasValidationErrors
            ? 'border-red-300 bg-red-50/80 ring-2 ring-red-100 dark:border-red-300 dark:bg-red-500/14 dark:ring-red-400/20'
            : hasValidationWarnings
              ? 'border-amber-300 bg-amber-50/80 ring-2 ring-amber-100 dark:border-amber-300 dark:bg-amber-500/14 dark:ring-amber-400/20'
              : runtimeClassName
                ? runtimeClassName
                : tone.className,
        relationshipHighlighted &&
          !selected &&
          'ring-2 ring-blue-300/70 shadow-[0_20px_52px_rgba(37,99,235,0.22)] dark:ring-blue-300/35 dark:shadow-[0_24px_58px_rgba(37,99,235,0.18)]'
      )}
      data-relationship-highlighted={relationshipHighlighted ? 'approval' : undefined}
    >
      <div
        className={cn(
          'absolute',
          isCompact
            ? 'inset-x-1 top-0 h-[3px] rounded-t-xl'
            : 'inset-y-0 left-0 w-1.5 rounded-l-xl',
          tone.accentClassName
        )}
      />
      {!readOnly && onRemove ? (
        <button
          type="button"
          aria-label={`Remove ${node.label}`}
          title={`Remove ${node.label}`}
          className="nodrag nopan absolute right-2 top-2 z-20 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/80 bg-white/95 text-neutral-500 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-white/10 dark:bg-slate-950 dark:text-slate-400 dark:hover:border-red-400/30 dark:hover:bg-red-500/10 dark:hover:text-red-200"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          onDoubleClick={(event) => {
            event.stopPropagation();
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
      {showInputConnector ? (
        <Handle
          type="target"
          position={inputConnectorPosition}
          title={
            node.type === workflowGraphNodeTypes.approval
              ? 'Approval required by the linked task'
              : 'Connect into this node'
          }
          className="workflow-node-connector workflow-node-connector-input h-5! w-5! rounded-full! border-2! border-white! opacity-100! shadow-md transition-transform hover:scale-125! dark:border-slate-950!"
          style={{
            ...(inputConnectorPosition === Position.Top ? { top: -11 } : { left: -11 }),
            zIndex: 10,
            backgroundColor: connectorColorForNode(node.type, 'input'),
          }}
          onClick={stopHandleClickPropagation}
          onDoubleClick={stopHandleClickPropagation}
        />
      ) : null}
      <div className="flex items-start gap-2.5">
        <div
          className={cn(
            'mt-0.5 flex shrink-0 items-center justify-center border border-white/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-slate-900',
            isCompact ? 'h-8 w-8 rounded-lg' : 'h-10 w-10 rounded-xl'
          )}
        >
          {tone.icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className={cn('grid min-w-0', isCompact ? 'gap-1 pr-2' : 'gap-2 pr-9')}>
            <p
              className={cn(
                'min-w-0 font-semibold text-neutral-900 dark:text-slate-100',
                isCompact ? 'line-clamp-2 text-[15px] leading-5' : 'truncate text-base leading-6'
              )}
            >
              {node.label}
            </p>
            {isCompact &&
              node.type === workflowGraphNodeTypes.task &&
              readDataString(node, 'agentName') && (
                <span className="truncate text-xs text-muted-foreground">
                  {readDataString(node, 'agentName')}
                </span>
              )}
            <div className="flex max-w-full flex-wrap gap-1.5 overflow-hidden">
              {visibleHeaderBadges.map((badge) => (
                <span key={badge.key} className="min-w-0 max-w-full">
                  {badge.node}
                </span>
              ))}
              {hiddenHeaderBadgeCount > 0 ? (
                <Badge
                  variant="outline"
                  className="shrink-0 border-white/80 bg-white/85 text-neutral-600 dark:border-white/10 dark:bg-white/6 dark:text-slate-300"
                  title={`${hiddenHeaderBadgeCount} more node status signals`}
                >
                  +{hiddenHeaderBadgeCount} more
                </Badge>
              ) : null}
            </div>
          </div>
          {runtimeLatestFailureSummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-medium leading-5 text-red-800 dark:text-red-200">
              Latest failure: {runtimeLatestFailureSummary}
            </p>
          ) : null}
          {runtimeLatestStepSummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-medium leading-5 text-violet-800 dark:text-violet-200">
              Latest step: {runtimeLatestStepSummary}
            </p>
          ) : null}
          {approvalRelationshipCue ? (
            <div
              className={cn(
                'mt-2 flex items-start gap-2 rounded-xl border px-2.5 py-2 text-xs shadow-sm',
                approvalRelationshipCue.className
              )}
            >
              <ShieldCheck
                className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', approvalRelationshipCue.iconClassName)}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="font-semibold uppercase tracking-[0.14em] opacity-75">
                  {approvalRelationshipCue.label}
                </div>
                <div className="line-clamp-2 font-semibold leading-5">
                  {approvalRelationshipCue.value}
                </div>
              </div>
            </div>
          ) : null}
          {runtimeRepeatedFailureLabel ? (
            <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-rose-800 dark:text-rose-200">
              Repeated failure: {runtimeRepeatedFailureLabel}
            </p>
          ) : null}
          {runtimeLatestMissingCredentialSummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-red-800 dark:text-red-200">
              Missing credential: {runtimeLatestMissingCredentialSummary}
            </p>
          ) : null}
          {runtimeLatestBlockedToolSummary && !runtimeLatestMissingCredentialSummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-amber-800 dark:text-amber-200">
              Blocked tool: {runtimeLatestBlockedToolSummary}
            </p>
          ) : null}
          {runtimeLatestMemoryContextSummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-medium leading-5 text-cyan-800 dark:text-cyan-200">
              Retrieved context: {runtimeLatestMemoryContextSummary}
            </p>
          ) : null}
          {runtimeLatestMissingMemorySummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-red-800 dark:text-red-200">
              Missing memory: {runtimeLatestMissingMemorySummary}
            </p>
          ) : null}
          {runtimeLatestMemoryAuthSummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-red-800 dark:text-red-200">
              Memory auth: {runtimeLatestMemoryAuthSummary}
            </p>
          ) : null}
          {runtimeLatestMemoryPermissionSummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-rose-800 dark:text-rose-200">
              Memory permission: {runtimeLatestMemoryPermissionSummary}
            </p>
          ) : null}
          {runtimeLatestStaleMemorySummary ? (
            <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-amber-800 dark:text-amber-200">
              Stale memory: {runtimeLatestStaleMemorySummary}
            </p>
          ) : null}
          {node.type === workflowGraphNodeTypes.tool ? (
            <div className="mt-2 rounded-lg border border-orange-200/80 bg-orange-50/80 px-2.5 py-2 dark:border-orange-300/20 dark:bg-orange-500/10">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-orange-700 dark:text-orange-200">
                Equipped tools
              </p>
              <p className="mt-0.5 line-clamp-2 text-xs font-semibold leading-5 text-orange-950 dark:text-orange-100">
                {toolSummary ?? 'No tools assigned yet'}
              </p>
            </div>
          ) : null}
          {shouldShowDescription ? (
            <p
              className={cn(
                'mt-2 line-clamp-2 text-neutral-600 dark:text-slate-300',
                isCompact ? 'text-xs leading-5' : 'text-sm leading-6'
              )}
            >
              {node.description}
            </p>
          ) : null}
          {isCompact && compactFallbackFact ? (
            <p className="mt-2 line-clamp-2 text-xs font-medium leading-5 text-neutral-600 dark:text-slate-300">
              {compactFallbackFact}
            </p>
          ) : null}
          {compactSupportingFacts.length > 0 ? (
            <div className="mt-2 grid gap-1 border-l-2 border-neutral-200 pl-2.5 text-[11px] leading-4 text-neutral-500 dark:border-white/12 dark:text-slate-400">
              {compactSupportingFacts.map((fact) => (
                <p key={fact} className="line-clamp-1">
                  {fact}
                </p>
              ))}
            </div>
          ) : null}
          {facts.length > 0 ? (
            <div className={cn('mt-2 flex flex-wrap gap-1.5', isCompact && 'hidden')}>
              {visibleFacts.map((fact) => (
                <span
                  key={fact}
                  className="rounded-full border border-white/80 bg-white/85 px-2 py-0.5 text-[11px] font-medium text-neutral-600 shadow-sm dark:border-white/10 dark:bg-white/6 dark:text-slate-300"
                >
                  {fact}
                </span>
              ))}
              {hiddenFactCount > 0 ? (
                <span className="rounded-full border border-white/80 bg-white/85 px-2 py-0.5 text-[11px] font-medium text-neutral-500 shadow-sm dark:border-white/10 dark:bg-white/6 dark:text-slate-400">
                  +{hiddenFactCount} more
                </span>
              ) : null}
            </div>
          ) : null}
          {taskBadges.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {visibleTaskBadges.map((badge) => (
                <Badge
                  key={badge}
                  variant="outline"
                  className={cn(
                    'bg-white/80 dark:border-white/10 dark:bg-white/6 dark:text-slate-200',
                    isCompact ? 'px-2.5 py-0.5 text-xs' : 'text-[11px]'
                  )}
                >
                  {badge}
                </Badge>
              ))}
              {hiddenTaskBadgeCount > 0 ? (
                <Badge
                  variant="outline"
                  className={cn(
                    'bg-white/80 dark:border-white/10 dark:bg-white/6 dark:text-slate-400',
                    isCompact ? 'px-2.5 py-0.5 text-xs' : 'text-[11px]'
                  )}
                >
                  +{hiddenTaskBadgeCount} more
                </Badge>
              ) : null}
            </div>
          ) : null}
          {canRequestSteering ? (
            <div className="nodrag nopan mt-2 flex">
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-sky-200 bg-white px-2.5 text-[11px] font-semibold text-sky-800 shadow-sm transition-colors hover:border-sky-300 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-sky-300/30 dark:bg-slate-950/72 dark:text-sky-100 dark:hover:bg-sky-500/12"
                disabled={isRuntimeControlPending}
                title="Request main-agent steering for this graph node"
                aria-label={`Request main-agent steering for ${node.label}`}
                onClick={(event) => {
                  event.stopPropagation();
                  runtimeControls?.onRequestSteering?.({
                    taskId: steeringTaskId,
                    agentId: steeringAgentId,
                  });
                }}
                onDoubleClick={(event) => event.stopPropagation()}
              >
                <Route className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Steer</span>
              </button>
            </div>
          ) : null}
          {runtimeControl ? (
            <div className="nodrag nopan mt-2 rounded-md border border-amber-200 bg-amber-50/80 px-2 py-2 text-[11px] text-amber-900 shadow-sm dark:border-amber-300/30 dark:bg-amber-500/12 dark:text-amber-100">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-semibold">{runtimeControl.label}</span>
                {runtimeControl.kind === 'resume' ? (
                  <button
                    type="button"
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-white px-2 font-medium text-emerald-800 shadow-sm hover:border-emerald-300 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-300/30 dark:bg-slate-950/72 dark:text-emerald-100 dark:hover:bg-emerald-500/12"
                    disabled={isRuntimeControlPending}
                    title={`Resume run ${shortRuntimeRunId(runtimeControl.runId)}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      runtimeControls?.onResumeRun?.(runtimeControl.runId);
                    }}
                    onDoubleClick={(event) => event.stopPropagation()}
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Resume</span>
                  </button>
                ) : null}
                {runtimeControl.kind === 'retryTask' && runtimeControlTaskId ? (
                  <button
                    type="button"
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-amber-200 bg-white px-2 font-medium text-amber-800 shadow-sm hover:border-amber-300 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-amber-300/30 dark:bg-slate-950/72 dark:text-amber-100 dark:hover:bg-amber-500/12"
                    disabled={isRuntimeControlPending}
                    title={`Retry failed task from run ${shortRuntimeRunId(runtimeControl.runId)}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      runtimeControls?.onRetryTask?.(runtimeControl.runId, runtimeControlTaskId);
                    }}
                    onDoubleClick={(event) => event.stopPropagation()}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Retry</span>
                  </button>
                ) : null}
                {runtimeControl.kind === 'checkpointResume' ? (
                  <button
                    type="button"
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-cyan-200 bg-white px-2 font-medium text-cyan-800 shadow-sm hover:border-cyan-300 hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-cyan-300/30 dark:bg-slate-950/72 dark:text-cyan-100 dark:hover:bg-cyan-500/12"
                    disabled={isRuntimeControlPending}
                    title={`Resume checkpoint from run ${shortRuntimeRunId(runtimeControl.runId)}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      runtimeControls?.onResumeFromCheckpoint?.(runtimeControl.runId);
                    }}
                    onDoubleClick={(event) => event.stopPropagation()}
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Resume</span>
                  </button>
                ) : null}
              </div>
              {runtimeControl.kind === 'nativeApproval' && runtimeControlToolId ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {runtimeControls?.onApproveTool ? (
                    <button
                      type="button"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-sky-200 bg-white px-2 font-medium text-sky-800 shadow-sm hover:border-sky-300 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-sky-300/30 dark:bg-slate-950/72 dark:text-sky-100 dark:hover:bg-sky-500/12"
                      disabled={isRuntimeControlPending}
                      title={`Approve ${runtimeControl.toolLabel ?? runtimeControlToolId}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        runtimeControls.onApproveTool?.(runtimeControl.runId, runtimeControlToolId);
                      }}
                      onDoubleClick={(event) => event.stopPropagation()}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </button>
                  ) : null}
                  {runtimeControls?.onRejectTool ? (
                    <button
                      type="button"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-white px-2 font-medium text-red-800 shadow-sm hover:border-red-300 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-300/30 dark:bg-slate-950/72 dark:text-red-100 dark:hover:bg-red-500/12"
                      disabled={isRuntimeControlPending}
                      title={`Reject ${runtimeControl.toolLabel ?? runtimeControlToolId}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        runtimeControls.onRejectTool?.(runtimeControl.runId, runtimeControlToolId);
                      }}
                      onDoubleClick={(event) => event.stopPropagation()}
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {runtimeEvent ? (
            <div
              className={cn(
                'mt-2 rounded-md border px-2 py-1.5 text-[11px] leading-4 shadow-sm',
                runtimeEventIsCurrent
                  ? 'border-sky-300 bg-sky-50 text-sky-900 ring-2 ring-sky-100 dark:border-sky-300 dark:bg-sky-500/14 dark:text-sky-100 dark:ring-sky-300/20'
                  : 'border-white/80 bg-white/85 text-neutral-600 dark:border-white/10 dark:bg-white/6 dark:text-slate-300'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold">
                  {runtimeEventTypeLabel(runtimeEvent)}
                </span>
                {runtimeEvent.status ? (
                  <span className="shrink-0 capitalize">{runtimeEvent.status}</span>
                ) : null}
              </div>
              {runtimePayloadSummary(runtimeEvent) ? (
                <div className="truncate">{runtimePayloadSummary(runtimeEvent)}</div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {showOutputConnector ? (
        <Handle
          type="source"
          position={outputConnectorPosition}
          title="Connect from this node"
          className="workflow-node-connector workflow-node-connector-output h-5! w-5! rounded-full! border-2! border-white! opacity-100! shadow-md transition-transform hover:scale-125! dark:border-slate-950!"
          style={{
            ...(outputConnectorPosition === Position.Bottom ? { bottom: -11 } : { right: -11 }),
            zIndex: 10,
            backgroundColor: connectorColorForNode(node.type, 'output'),
          }}
          onClick={stopHandleClickPropagation}
          onDoubleClick={stopHandleClickPropagation}
        />
      ) : null}
    </div>
  );
}
