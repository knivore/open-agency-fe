import type { ConversationMessage } from '@/types/conversations';
import { isRecord } from '@/lib/utils';
import { workflowSummaryFromMessage } from '../approvals/approvalDetails';
import { executionPayloadFromMessage } from './toolCalls';
import { stringRecordValue } from './payload';

export const DOCUMENT_UPLOAD_ACCEPT = '.txt,.md,.markdown,.csv,.json,.log,.html,.htm,.pdf,.docx';

export type GeneratedConversationFile = {
  id: string;
  title: string;
  type: string;
  detail?: string;
  createdAt: string;
};

export function generatedFilesFromMessages(messages: ConversationMessage[]) {
  const files = new Map<string, GeneratedConversationFile>();

  for (const message of messages) {
    const content = isRecord(message.content) ? message.content : null;

    if (
      message.message_type === 'workflow_proposal' ||
      message.message_type === 'workflow_update_proposal'
    ) {
      const workflow = workflowSummaryFromMessage(message);
      const id = `workflow-${message.id}`;
      files.set(id, {
        id,
        title: workflow?.name ?? 'Generated workflow proposal',
        type: message.message_type === 'workflow_update_proposal' ? 'Workflow update' : 'Workflow',
        detail: workflow?.id ? `Workflow ID: ${workflow.id}` : undefined,
        createdAt: message.created_at,
      });
    }

    if (message.message_type === 'execution_completed') {
      const execution = executionPayloadFromMessage(message);
      if (execution?.finalOutput != null || execution?.executionId) {
        const id = `execution-${message.id}`;
        files.set(id, {
          id,
          title: execution.workflowName ?? execution.executionId ?? 'Generated execution output',
          type: 'Execution output',
          detail: execution.executionId ? `Execution ID: ${execution.executionId}` : undefined,
          createdAt: message.created_at,
        });
      }
    }

    const candidateCollections = [
      content?.artifacts,
      content?.generated_files,
      content?.generatedFiles,
      content?.files,
    ];

    candidateCollections.forEach((collection, collectionIndex) => {
      if (!Array.isArray(collection)) {
        return;
      }
      collection.forEach((item, itemIndex) => {
        if (!isRecord(item)) {
          return;
        }
        const title =
          stringRecordValue(item, ['name', 'filename', 'file_name', 'title', 'id']) ??
          'Generated file';
        const artifactId = stringRecordValue(item, ['id', 'artifact_id', 'document_id']);
        const type = stringRecordValue(item, ['artifact_type', 'type', 'media_type']) ?? 'Artifact';
        const uri = stringRecordValue(item, ['uri', 'url', 'storage_uri']);
        const id = `generated-${message.id}-${collectionIndex}-${artifactId ?? itemIndex}`;
        files.set(id, {
          id,
          title,
          type,
          detail: uri ?? artifactId ?? undefined,
          createdAt: message.created_at,
        });
      });
    });
  }

  return Array.from(files.values()).sort(
    (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  );
}
