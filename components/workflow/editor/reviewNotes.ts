import type { JsonObject } from '@/types/api';
import type { WorkflowDefinition } from '@/types/workflows';

type WorkflowGraphReviewTargetType = 'task' | 'approval' | 'agent' | 'tool' | 'memory' | 'artifact';

export interface WorkflowGraphReviewTarget {
  type: WorkflowGraphReviewTargetType;
  id: string;
  label: string;
}

interface WorkflowGraphReviewNote extends JsonObject {
  target_type: WorkflowGraphReviewTargetType;
  target_id: string;
  note: string;
  updated_at: string;
  updated_by?: string | null;
}

export const workflowGraphReviewNotesMetadataKey = 'workflow_graph_review_notes';

export function workflowGraphReviewNoteKey(target: Pick<WorkflowGraphReviewTarget, 'type' | 'id'>) {
  return `${target.type}:${target.id}`;
}

function isWorkflowGraphReviewTargetType(value: unknown): value is WorkflowGraphReviewTargetType {
  return (
    value === 'task' ||
    value === 'approval' ||
    value === 'agent' ||
    value === 'tool' ||
    value === 'memory' ||
    value === 'artifact'
  );
}

function isWorkflowGraphReviewNote(value: unknown): value is WorkflowGraphReviewNote {
  return Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    isWorkflowGraphReviewTargetType((value as { target_type?: unknown }).target_type) &&
    typeof (value as { target_id?: unknown }).target_id === 'string' &&
    typeof (value as { note?: unknown }).note === 'string' &&
    typeof (value as { updated_at?: unknown }).updated_at === 'string'
  );
}

export function workflowGraphReviewNotesFor(
  workflow: Pick<WorkflowDefinition, 'metadata'> | null | undefined
) {
  const notes = workflow?.metadata?.[workflowGraphReviewNotesMetadataKey];
  return Array.isArray(notes) ? notes.filter(isWorkflowGraphReviewNote) : [];
}

export function nextWorkflowGraphReviewNotes(
  currentNotes: WorkflowGraphReviewNote[],
  target: WorkflowGraphReviewTarget,
  note: string,
  actorUserId: string
) {
  const nextNote = note.trim();
  const targetKey = workflowGraphReviewNoteKey(target);
  const retainedNotes = currentNotes.filter(
    (candidate) =>
      workflowGraphReviewNoteKey({ type: candidate.target_type, id: candidate.target_id }) !==
      targetKey
  );

  if (!nextNote) {
    return retainedNotes;
  }

  return [
    ...retainedNotes,
    {
      target_type: target.type,
      target_id: target.id,
      note: nextNote,
      updated_at: new Date().toISOString(),
      updated_by: actorUserId,
    },
  ];
}
