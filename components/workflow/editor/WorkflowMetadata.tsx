import { useState, type Ref } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/library/shadcn/tabs';
import { NativeSelect } from '@/components/library/shadcn/select';
import { SettingsPanel, settingsSections } from './SettingsPanel';
import type { WorkflowDefinition, WorkflowCapabilityTag } from '@/types/workflows';
import { labelForEntrypointTask } from '@/components/workflow/useWorkflowEditorDraft';
import {
  WORKFLOW_CAPABILITY_OPTIONS,
  writeWorkflowCapabilityTags,
} from '@/lib/workflows/capabilities';
import {
  WorkflowToneDot,
  WorkflowSettingsSection,
  WorkflowReadOnlySummaryField,
  WorkflowStateValue,
} from '@/components/workflow/WorkflowSettingsPrimitives';
import { resolveWorkflowExecutionHost } from '@/lib/workflows/executionPayload';
import type { WorkflowChangeSummary } from '@/lib/workflows/workflowChangeSummary';
import { WorkflowVersionHistory } from '@/components/workflow/WorkflowGovernancePanel';
import WorkflowMetadataEditor from '@/components/workflow/WorkflowMetadataEditor';
import WorkflowApiAccessPanel from '@/components/workflow/WorkflowApiAccessPanel';
import WorkflowWebhooksPanel from '@/components/workflow/WorkflowWebhooksPanel';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { WorkflowPreviewModel } from './useWorkflowPreview';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { EditorGraphModel } from './editorGraph';
import { RunConfiguration } from './RunConfiguration';
import type { WorkflowOperationsModel } from './useWorkflowOperations';
import type { WorkflowSaveModel } from './useWorkflowSave';
import type { WorkflowCommandsModel } from './workflowCommands';
import { Badge } from '../../library/shadcn/badge';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '../../library/shadcn/accordion';

export function WorkflowMetadata({
  open,
  onOpenChange,
  triggerRef,
  draft,
  preview,
  resources,
  graph,
  workflow,
  operations,
  save,
  commands,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: Ref<HTMLButtonElement>;
  draft: WorkflowDraftStateModel;
  preview: WorkflowPreviewModel;
  resources: WorkflowResourcesModel;
  graph: EditorGraphModel;
  workflow: WorkflowDefinition;
  operations: WorkflowOperationsModel;
  save: WorkflowSaveModel;
  commands: WorkflowCommandsModel;
}) {
  const {
    effectiveEntrypointTaskId,
    visibleTaskDefinitions,
    name,
    description,
    isEditing,
    hasUnsavedChanges,
    entrypoint,
    defaultRuntimeAdapterId,
    executionHost,
    restartActiveExecutions,
    workflowMetadata,
    workflowNameInvalid,
    workflowDescriptionInvalid,
    draftValidationIssues,
    setName,
    setDescription,
    setEntrypoint,
    selectDefaultRuntimeAdapter,
    setExecutionHost,
    setRestartActiveExecutions,
    replaceWorkflowMetadata,
  } = draft;
  const {
    selectedRunRuntimeAdapterId,
    preferredRuntimeAdapterId,
    displayedWorkflowMonitoring,
    effectiveRestartActiveExecutions,
    selectedExecutionHost,
    runtimeAdapters,
    autoSaveStatus,
    lastAutoSavedAt,
  } = preview;
  const {
    schedulesQuery,
    monitoringEventsQuery,
    sharedMemoryQuery,
    workflowMemoriesQuery,
    workflowId,
  } = resources;
  const { effectiveWorkflowCapabilityTags, draftChangeSummary } = graph;
  const [section, setSection] = useState('General');
  const runConfigurationTriggerClass =
    'group relative min-w-0 scroll-mt-36 rounded-xl p-3 text-left hover:bg-accent/40 lg:scroll-mt-20 [&>svg]:absolute [&>svg]:right-4 [&>svg]:top-5';

  const renderConfigurationTrigger = (title: string, summary: string) => (
    <div className="flex min-w-0 flex-1 items-start gap-3 pr-1">
      <span
        className="mt-1 h-11 w-1.5 rounded-full bg-linear-to-b from-violet-500 to-sky-500 shadow-sm shadow-violet-100 dark:shadow-none"
        aria-hidden="true"
      />
      <div className="min-w-0 space-y-1.5">
        <div className="text-lg font-semibold text-neutral-950 dark:text-slate-100">{title}</div>
        <p className="text-sm font-normal text-neutral-500 dark:text-slate-400">{summary}</p>
      </div>
    </div>
  );

  const { updateMutation } = save;
  const { handleSave } = commands;

  const formatPreviewDate = (value?: string | null) => {
    if (!value) {
      return 'No next run';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }

    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  };

  const previewEntrypoint = labelForEntrypointTask(
    effectiveEntrypointTaskId,
    visibleTaskDefinitions
  );
  const previewRuntimeAdapter =
    selectedRunRuntimeAdapterId || preferredRuntimeAdapterId || 'No adapter';
  const previewScheduleCount = schedulesQuery.data?.length ?? 0;
  const previewNextSchedule = schedulesQuery.data
    ?.map((schedule) => schedule.next_fire_at)
    .filter(Boolean)
    .sort()[0];
  const previewMonitoring = displayedWorkflowMonitoring?.exempted
    ? 'Exempt'
    : displayedWorkflowMonitoring?.enabled === false
      ? 'Off'
      : (displayedWorkflowMonitoring?.level ?? 'Not reported');
  const previewPendingProposals =
    monitoringEventsQuery.data?.proposals?.filter((proposal) =>
      (proposal.approval_requests ?? []).some((approval) => approval.status === 'pending')
    ).length ?? 0;
  const previewMemoryEnabled = sharedMemoryQuery.data?.enabled === true;
  const previewMemoryCount = workflowMemoriesQuery.data?.length ?? 0;
  const effectiveWorkflowCapabilityLabels = WORKFLOW_CAPABILITY_OPTIONS.filter((option) =>
    effectiveWorkflowCapabilityTags.includes(option.tag)
  ).map((option) => option.label);
  const activeRunsBehaviorLabel = effectiveRestartActiveExecutions
    ? 'Active runs restart'
    : 'Active runs stay current';
  const activeRunsBehaviorDescription = effectiveRestartActiveExecutions
    ? 'Running executions restart after the workflow is saved.'
    : 'Running executions continue unchanged. Future runs use the saved workflow.';
  const renderWorkflowMetadataPreview = () => (
    <div
      aria-hidden="true"
      data-workflow-metadata-preview="true"
      className="mt-3 h-[150px] overflow-hidden text-left [mask-image:linear-gradient(black_45%,transparent)]"
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground md:grid-cols-3 xl:grid-cols-5">
          <div className="space-y-1 rounded-lg border border-violet-100 bg-white/80 px-3 py-2 shadow-sm shadow-violet-100/30 dark:border-violet-400/20 dark:bg-violet-500/8 dark:shadow-none">
            <div className="font-medium text-neutral-900 dark:text-slate-100">Identity</div>
            <div className="truncate text-neutral-600 dark:text-slate-300">{previewEntrypoint}</div>
            <div className="flex items-center gap-1.5 text-neutral-500 dark:text-slate-400">
              <WorkflowToneDot tone={effectiveRestartActiveExecutions ? 'amber' : 'emerald'} />
              <span className="truncate">{activeRunsBehaviorLabel}</span>
            </div>
            <div className="truncate text-neutral-500 dark:text-slate-400">
              {effectiveWorkflowCapabilityLabels.length > 0
                ? effectiveWorkflowCapabilityLabels.join(' · ')
                : 'No capabilities'}
            </div>
          </div>
          <div className="space-y-1 rounded-lg border border-sky-100 bg-white/80 px-3 py-2 shadow-sm shadow-neutral-100/70 dark:border-sky-400/18 dark:bg-sky-500/8 dark:shadow-none">
            <div className="font-medium text-neutral-900 dark:text-slate-100">Execution</div>
            <div className="truncate text-neutral-600 dark:text-slate-300">
              {previewRuntimeAdapter}
            </div>
            <div className="text-neutral-500 dark:text-slate-400">
              {selectedExecutionHost} · {workflow.allowed_runtime_adapter_ids?.length ?? 0} allowed
            </div>
          </div>
          <div className="space-y-1 rounded-lg border border-amber-100 bg-white/80 px-3 py-2 shadow-sm shadow-neutral-100/70 dark:border-amber-300/18 dark:bg-amber-400/8 dark:shadow-none">
            <div className="font-medium text-neutral-900 dark:text-slate-100">Schedules</div>
            <div className="text-neutral-600 dark:text-slate-300">
              {previewScheduleCount} configured
            </div>
            <div className="truncate text-neutral-500 dark:text-slate-400">
              {formatPreviewDate(previewNextSchedule)}
            </div>
          </div>
          <div className="space-y-1 rounded-lg border border-emerald-100 bg-white/80 px-3 py-2 shadow-sm shadow-neutral-100/70 dark:border-emerald-300/18 dark:bg-emerald-500/8 dark:shadow-none">
            <div className="font-medium text-neutral-900 dark:text-slate-100">Monitoring</div>
            <div className="truncate text-neutral-600 dark:text-slate-300">{previewMonitoring}</div>
            <div className="text-neutral-500 dark:text-slate-400">
              {previewPendingProposals} pending proposals
            </div>
          </div>
          <div className="space-y-1 rounded-lg border border-cyan-100 bg-white/80 px-3 py-2 shadow-sm shadow-neutral-100/70 dark:border-cyan-300/18 dark:bg-cyan-500/8 dark:shadow-none">
            <div className="font-medium text-neutral-900 dark:text-slate-100">Knowledge</div>
            <div className="text-neutral-600 dark:text-slate-300">
              {previewMemoryEnabled ? 'Memory on' : 'Memory off'}
            </div>
            <div className="text-neutral-500 dark:text-slate-400">
              {previewMemoryCount} workflow memories
            </div>
          </div>
        </div>
        <div className="grid gap-2 text-xs text-neutral-600 dark:text-slate-300 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="space-y-1.5">
            <div className="font-medium text-neutral-700 dark:text-slate-200">Name</div>
            <div className="truncate rounded-md border border-neutral-200 bg-white px-3 py-2 text-neutral-500 shadow-sm dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-300 dark:shadow-none">
              {name || workflow.name || 'Untitled workflow'}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-medium text-neutral-700 dark:text-slate-200">Description</div>
            <div className="truncate rounded-md border border-neutral-200 bg-white px-3 py-2 text-neutral-500 shadow-sm dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-300 dark:shadow-none">
              {description || workflow.description || 'No description'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderReadOnlyWorkflowMetadata = () => (
    <WorkflowSettingsSection
      title="Identity and execution"
      description="Saved workflow identity, default runtime, and active-run behavior."
      tone="violet"
      className="workflow-surface-metadata"
    >
      <dl className="grid gap-3 text-sm md:grid-cols-2 xl:grid-cols-4">
        <WorkflowReadOnlySummaryField label="Name" className="xl:col-span-2">
          <WorkflowStateValue>{workflow.name || 'Untitled'}</WorkflowStateValue>
        </WorkflowReadOnlySummaryField>
        <WorkflowReadOnlySummaryField label="Entrypoint" className="xl:col-span-2">
          <WorkflowStateValue>
            {labelForEntrypointTask(effectiveEntrypointTaskId, visibleTaskDefinitions)}
          </WorkflowStateValue>
        </WorkflowReadOnlySummaryField>
        <WorkflowReadOnlySummaryField label="Default runtime">
          <WorkflowStateValue>
            {workflow.default_runtime_adapter_id || 'No adapter'}
          </WorkflowStateValue>
        </WorkflowReadOnlySummaryField>
        <WorkflowReadOnlySummaryField label="Default host">
          <WorkflowStateValue>{resolveWorkflowExecutionHost(workflow)}</WorkflowStateValue>
        </WorkflowReadOnlySummaryField>
        <WorkflowReadOnlySummaryField label="Allowed adapters">
          <WorkflowStateValue>
            {workflow.allowed_runtime_adapter_ids?.length ?? 0}
          </WorkflowStateValue>
        </WorkflowReadOnlySummaryField>
        <WorkflowReadOnlySummaryField label="Capabilities">
          {effectiveWorkflowCapabilityLabels.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {effectiveWorkflowCapabilityLabels.map((label) => (
                <Badge key={label} variant="secondary">
                  {label}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="text-sm text-neutral-500 dark:text-slate-400">None declared</span>
          )}
        </WorkflowReadOnlySummaryField>
        <WorkflowReadOnlySummaryField label="Description" className="md:col-span-2">
          <div className="text-neutral-900 dark:text-slate-100">
            {workflow.description || 'No description'}
          </div>
        </WorkflowReadOnlySummaryField>
        <WorkflowReadOnlySummaryField label="Active run behavior" className="md:col-span-2">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <WorkflowToneDot tone={effectiveRestartActiveExecutions ? 'amber' : 'emerald'} />
              <WorkflowStateValue>{activeRunsBehaviorLabel}</WorkflowStateValue>
            </div>
            <p className="text-xs text-neutral-500 dark:text-slate-400">
              {activeRunsBehaviorDescription}
            </p>
          </div>
        </WorkflowReadOnlySummaryField>
      </dl>
    </WorkflowSettingsSection>
  );

  const emptyChangeSummary: WorkflowChangeSummary = {
    groups: [],
    totalAdded: 0,
    totalChanged: 0,
    totalRemoved: 0,
    totalChanges: 0,
    hasChanges: false,
  };

  const renderWorkflowChangeSummaryContent = (
    summary: WorkflowChangeSummary,
    emptyMessage: string
  ) => (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Badge variant="outline">{summary.totalAdded} added</Badge>
        <Badge variant="outline">{summary.totalChanged} changed</Badge>
        <Badge variant="outline">{summary.totalRemoved} removed</Badge>
      </div>
      {summary.hasChanges ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {summary.groups.map((group) => {
            const visibleDetails = group.details.slice(0, 3);
            const hiddenDetailCount = Math.max(0, group.details.length - visibleDetails.length);
            const groupChangeCount = group.added + group.changed + group.removed;

            return (
              <section
                key={group.id}
                className="rounded-md border border-sky-100 bg-white/80 p-3 text-sm dark:border-sky-300/15 dark:bg-slate-950/60"
              >
                <div className="flex items-center justify-between gap-3">
                  <h5 className="font-semibold text-neutral-900 dark:text-slate-100">
                    {group.label}
                  </h5>
                  <span className="shrink-0 text-xs text-neutral-500 dark:text-slate-400">
                    {groupChangeCount} change{groupChangeCount === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-neutral-500 dark:text-slate-400">
                  {group.added} added, {group.changed} changed, {group.removed} removed
                </p>
                <ul className="mt-2 space-y-1 text-xs leading-5 text-neutral-700 dark:text-slate-300">
                  {visibleDetails.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                  {hiddenDetailCount > 0 ? <li>+{hiddenDetailCount} more</li> : null}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-neutral-500 dark:text-slate-400">{emptyMessage}</p>
      )}
    </div>
  );

  const renderDraftChangeSummary = () => {
    if (!isEditing) {
      return null;
    }

    const summary = hasUnsavedChanges ? draftChangeSummary : emptyChangeSummary;

    return (
      <WorkflowSettingsSection
        title="Draft Change Summary"
        description="Review graph and metadata edits against the last saved workflow before saving."
        tone={summary.hasChanges ? 'sky' : 'neutral'}
      >
        {renderWorkflowChangeSummaryContent(
          summary,
          'No draft changes since the last saved workflow.'
        )}
      </WorkflowSettingsSection>
    );
  };

  return (
    <Accordion
      id="workflow-metadata"
      type="single"
      collapsible
      value={open ? 'workflow-metadata' : ''}
      onValueChange={(value) => onOpenChange(!!value)}
      className="agency-surface-raised min-w-0 rounded-xl border p-1.5"
    >
      <AccordionItem value="workflow-metadata" className="group border-0">
        <AccordionTrigger ref={triggerRef} className={runConfigurationTriggerClass}>
          <div className="flex min-w-0 flex-1 flex-col">
            {renderConfigurationTrigger(
              'Configuration & governance',
              isEditing
                ? 'Name, description, entrypoint, runtime defaults, and active-run controls'
                : 'Identity, runtime defaults, schedule, monitoring, memory, and workflow settings'
            )}
            {!open && renderWorkflowMetadataPreview()}
          </div>
        </AccordionTrigger>
        <AccordionContent
          className="min-w-0 px-2 pb-2"
          contentClassName="animate-none! transition-none!"
        >
          <Tabs value={section} onValueChange={setSection}>
            <TabsList aria-label="Configuration sections" className="hidden w-full md:flex">
              {settingsSections.map((name) => (
                <TabsTrigger value={name} key={name}>
                  {name}
                </TabsTrigger>
              ))}
            </TabsList>
            <NativeSelect
              className="md:hidden"
              aria-label="Configuration section"
              value={section}
              onChange={(event) => setSection(event.target.value)}
            >
              {settingsSections.map((name) => (
                <option value={name} key={name}>
                  {name}
                </option>
              ))}
            </NativeSelect>
            <SettingsPanel value="General">
              {isEditing ? (
                <WorkflowMetadataEditor
                  name={name}
                  description={description}
                  entrypoint={entrypoint}
                  defaultRuntimeAdapterId={defaultRuntimeAdapterId}
                  executionHost={executionHost}
                  restartActiveExecutions={restartActiveExecutions}
                  workflowMetadata={workflowMetadata}
                  workflowCapabilityTags={effectiveWorkflowCapabilityTags}
                  visibleTaskDefinitions={visibleTaskDefinitions}
                  runtimeAdapters={runtimeAdapters}
                  workflowNameInvalid={workflowNameInvalid}
                  workflowDescriptionInvalid={workflowDescriptionInvalid}
                  draftValidationIssues={draftValidationIssues}
                  hasUnsavedChanges={hasUnsavedChanges}
                  isSaving={updateMutation.isPending}
                  autoSaveStatus={autoSaveStatus}
                  lastAutoSavedAt={lastAutoSavedAt}
                  onNameChange={setName}
                  onDescriptionChange={setDescription}
                  onEntrypointChange={setEntrypoint}
                  onDefaultRuntimeAdapterChange={selectDefaultRuntimeAdapter}
                  onExecutionHostChange={setExecutionHost}
                  onRestartActiveExecutionsChange={setRestartActiveExecutions}
                  onWorkflowMetadataChange={replaceWorkflowMetadata}
                  onWorkflowCapabilityTagsChange={(nextTags: WorkflowCapabilityTag[]) =>
                    replaceWorkflowMetadata(writeWorkflowCapabilityTags(workflowMetadata, nextTags))
                  }
                  onSave={() => {
                    void handleSave();
                  }}
                />
              ) : (
                renderReadOnlyWorkflowMetadata()
              )}
            </SettingsPanel>
            <SettingsPanel value="History">
              {renderDraftChangeSummary()}
              <WorkflowVersionHistory workflowId={workflowId} />
            </SettingsPanel>
            <SettingsPanel value="API & webhooks">
              <WorkflowApiAccessPanel workflowId={workflowId} />
              <WorkflowWebhooksPanel workflowId={workflowId} />
            </SettingsPanel>
            <RunConfiguration
              draft={draft}
              resources={resources}
              operations={operations}
              graph={graph}
              preview={preview}
              commands={commands}
            />
          </Tabs>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
