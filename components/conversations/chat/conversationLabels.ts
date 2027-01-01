import type {
  Conversation,
  ConversationContextUsage,
  ApprovalRequest,
  ConversationMessage,
} from '@/types/conversations';
import type { DocumentIngestionResult, DocumentUploadMode } from '@/types/documents';
import { formatAssistantMarkdownText } from '@/components/conversations/AssistantMarkdown';

export function conversationDisplayTitle(conversation: Conversation) {
  const trimmed = conversation.title?.trim();
  if (trimmed) {
    return trimmed;
  }
  return `Conversation ${conversation.id.slice(0, 8)}`;
}

export function formatConversationTimestamp(value: string) {
  return new Date(value).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTokenCount(tokens: number | null | undefined) {
  if (tokens == null || !Number.isFinite(tokens)) {
    return 'Unknown';
  }
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(tokens >= 10_000_000 ? 0 : 1)}M`;
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(tokens >= 10_000 ? 0 : 1)}k`;
  }
  return String(tokens);
}

export function conversationDocumentNote(
  ingestion: DocumentIngestionResult,
  requestedMode: DocumentUploadMode
) {
  const mode = ingestion.upload_mode ?? requestedMode;
  if (mode === 'context') {
    return `Attached document "${ingestion.filename}" to this message (${ingestion.document_id}).`;
  }
  if (mode === 'both') {
    return (
      `Attached document "${ingestion.filename}" to this message and saved it for retrieval as ` +
      `${ingestion.chunks_created} chunk${ingestion.chunks_created === 1 ? '' : 's'} (${ingestion.document_id}).`
    );
  }
  return (
    `Uploaded document "${ingestion.filename}" into memory as ${ingestion.chunks_created} chunk` +
    `${ingestion.chunks_created === 1 ? '' : 's'} (${ingestion.document_id}).`
  );
}

export function contextUsageTone(usage: ConversationContextUsage | null | undefined) {
  switch (usage?.status) {
    case 'overflow':
    case 'critical':
      return {
        border: 'border-red-200',
        background: 'bg-red-50',
        text: 'text-red-800',
        bar: 'bg-red-500',
        label: 'Compact now',
      };
    case 'warning':
      return {
        border: 'border-amber-200',
        background: 'bg-amber-50',
        text: 'text-amber-800',
        bar: 'bg-amber-500',
        label: 'Compact soon',
      };
    default:
      return {
        border: 'border-slate-200',
        background: 'bg-slate-50',
        text: 'text-slate-600',
        bar: 'bg-primary-500',
        label: 'Context',
      };
  }
}

export function approvalLabel(approval: ApprovalRequest | undefined) {
  if (!approval) {
    return null;
  }
  if (approval.status === 'approved') {
    return 'Approved';
  }
  if (approval.status === 'rejected') {
    return 'Rejected';
  }
  if (approval.status === 'cancelled') {
    return 'Cancelled';
  }
  return 'Pending approval';
}

function incompleteReply(message: ConversationMessage) {
  return message.message_type === 'assistant_text' && message.metadata?.output_truncated === true;
}

export function voiceAnswer(message?: ConversationMessage) {
  const text = message?.plain_text?.trim();
  return message && text && incompleteReply(message) ? `Reply incomplete. ${text}` : text;
}

export function messageText(message: ConversationMessage) {
  if (typeof message.plain_text === 'string' && message.plain_text.trim()) {
    return formatAssistantMarkdownText(message.plain_text);
  }
  if (message.content && typeof message.content.text === 'string') {
    return formatAssistantMarkdownText(message.content.text);
  }
  return message.message_type;
}

export function formatTimestamp(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function messageTypeLabel(message: ConversationMessage, assistantLabel: string) {
  if (incompleteReply(message)) return `${assistantLabel} · Reply incomplete`;
  switch (message.message_type) {
    case 'approval_request':
      return 'Approval request';
    case 'approval_result':
      return 'Approval result';
    case 'execution_started':
      return message.content?.status === 'queued' ? 'Execution queued' : 'Execution started';
    case 'execution_completed':
      return 'Execution completed';
    case 'workflow_proposal':
      return 'Workflow proposal';
    case 'workflow_update_proposal':
      return 'Workflow update';
    default:
      return message.role === 'user'
        ? 'You'
        : message.role === 'assistant'
          ? assistantLabel
          : 'System';
  }
}

export function messageShellClasses(message: ConversationMessage) {
  if (message.role === 'user') {
    return 'ml-auto rounded-br-sm bg-accent text-accent-foreground';
  }
  if (message.role === 'assistant') {
    if (message.message_type === 'approval_request') {
      return 'border border-amber-200 bg-amber-50 text-amber-950 shadow-sm dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100 dark:shadow-none';
    }
    if (message.message_type === 'approval_result') {
      return 'border border-emerald-200 bg-emerald-50 text-emerald-950 shadow-sm dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100 dark:shadow-none';
    }
    return 'text-foreground';
  }
  if (message.message_type === 'execution_completed') {
    return 'mx-auto border border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100';
  }
  if (message.message_type === 'execution_started') {
    return 'mx-auto border border-border bg-accent text-primary dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100';
  }
  return 'mx-auto bg-muted text-foreground';
}

export function metadataToneClasses(message: ConversationMessage) {
  return message.role === 'assistant' ? 'text-primary' : 'text-foreground';
}

export function transcriptWidthClasses(message: ConversationMessage) {
  return message.role === 'system' ? 'max-w-xl' : 'max-w-3xl';
}

export function approvalBadgeVariant(
  approval: ApprovalRequest | undefined
): 'secondary' | 'outline' | 'successful' | 'failed' {
  if (!approval) {
    return 'outline';
  }
  if (approval.status === 'approved') {
    return 'successful';
  }
  if (approval.status === 'rejected' || approval.status === 'cancelled') {
    return 'failed';
  }
  return 'secondary';
}
