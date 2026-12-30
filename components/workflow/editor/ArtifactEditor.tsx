import {
  type WorkflowArtifactDefinition,
  workflowArtifactDefinitionsMetadataKey,
} from '@/types/workflows';
import { FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { WorkflowSelectionModel } from './useWorkflowSelection';
import type { WorkflowResourcesModel } from './useWorkflowResources';
import type { WorkflowDraftStateModel } from './useWorkflowDraftState';
import type { EditorGraphModel } from './editorGraph';
import { Badge } from '../../library/shadcn/badge';
import { Input } from '../../library/shadcn/input';
import { Textarea } from '../../library/shadcn/textarea';

export function ArtifactEditor({
  selection,
  resources,
  draft,
  graph,
}: {
  selection: WorkflowSelectionModel;
  resources: WorkflowResourcesModel;
  draft: WorkflowDraftStateModel;
  graph: EditorGraphModel;
}) {
  const { selectedGraphArtifact, workflowArtifactDefinitions, taskMap } = selection;
  const { selectedGraphArtifactId } = resources;
  const { isEditing, applyWorkflowDefinition, visibleTaskDefinitions } = draft;
  const { resolvedWorkflowPreview } = graph;

  if (!selectedGraphArtifact || !selectedGraphArtifactId) {
    return null;
  }

  const updateSelectedArtifact = (updates: Partial<WorkflowArtifactDefinition>) => {
    if (!isEditing) {
      return;
    }

    applyWorkflowDefinition({
      ...resolvedWorkflowPreview,
      metadata: {
        ...(resolvedWorkflowPreview.metadata ?? {}),
        [workflowArtifactDefinitionsMetadataKey]: workflowArtifactDefinitions.map((artifact) =>
          artifact.id === selectedGraphArtifactId ? { ...artifact, ...updates } : artifact
        ),
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold text-amber-950 dark:text-amber-100">
          Artifact Output
        </h3>
        <p className="text-sm text-neutral-500 dark:text-slate-300">
          Define the durable output this workflow should produce and optionally link it to the task
          that creates it.
        </p>
      </div>

      <div className="space-y-4 rounded-md border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-300/20 dark:bg-amber-500/10">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{selectedGraphArtifact.artifact_type || 'output'}</Badge>
          {selectedGraphArtifact.media_type ? (
            <Badge variant="secondary">{selectedGraphArtifact.media_type}</Badge>
          ) : null}
          {selectedGraphArtifact.producer_task_id ? (
            <Badge variant="secondary">
              Produced by{' '}
              {taskMap.get(selectedGraphArtifact.producer_task_id)?.name ||
                selectedGraphArtifact.producer_task_id}
            </Badge>
          ) : (
            <Badge variant="outline">No producer task</Badge>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Name" htmlFor={`workflow-artifact-name-${selectedGraphArtifactId}`}>
            <Input
              id={`workflow-artifact-name-${selectedGraphArtifactId}`}
              value={selectedGraphArtifact.name}
              disabled={!isEditing}
              onChange={(event) => updateSelectedArtifact({ name: event.target.value })}
            />
          </FormField>
          <FormField label="Type" htmlFor={`workflow-artifact-type-${selectedGraphArtifactId}`}>
            <Input
              id={`workflow-artifact-type-${selectedGraphArtifactId}`}
              value={selectedGraphArtifact.artifact_type ?? ''}
              placeholder="output"
              disabled={!isEditing}
              onChange={(event) =>
                updateSelectedArtifact({ artifact_type: event.target.value.trim() || null })
              }
            />
          </FormField>
        </div>

        <FormField
          label="Description"
          htmlFor={`workflow-artifact-description-${selectedGraphArtifactId}`}
        >
          <Textarea
            id={`workflow-artifact-description-${selectedGraphArtifactId}`}
            value={selectedGraphArtifact.description ?? ''}
            disabled={!isEditing}
            rows={3}
            onChange={(event) => updateSelectedArtifact({ description: event.target.value })}
          />
        </FormField>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            label="Media Type"
            htmlFor={`workflow-artifact-media-${selectedGraphArtifactId}`}
          >
            <Input
              id={`workflow-artifact-media-${selectedGraphArtifactId}`}
              value={selectedGraphArtifact.media_type ?? ''}
              placeholder="text/markdown"
              disabled={!isEditing}
              onChange={(event) =>
                updateSelectedArtifact({ media_type: event.target.value.trim() || null })
              }
            />
          </FormField>
          <FormField
            label="Producer Task"
            htmlFor={`workflow-artifact-producer-${selectedGraphArtifactId}`}
          >
            <NativeSelect
              id={`workflow-artifact-producer-${selectedGraphArtifactId}`}
              value={selectedGraphArtifact.producer_task_id ?? ''}
              disabled={!isEditing}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-950 dark:text-slate-100"
              onChange={(event) =>
                updateSelectedArtifact({ producer_task_id: event.target.value || null })
              }
            >
              <option value="">No producer task</option>
              {visibleTaskDefinitions.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.name || task.id}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        </div>
      </div>

      {!isEditing ? (
        <p className="text-xs text-neutral-500">Switch to edit mode to modify this artifact.</p>
      ) : null}
    </div>
  );
}
