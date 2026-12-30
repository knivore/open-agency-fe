import { RefreshCw } from 'lucide-react';
import Link from 'next/link';
import type { ConversationMessage, ApprovalRequest } from '@/types/conversations';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import { isRecord } from '@/lib/utils';
import WorkflowRunActionButton from '@/components/workflow/WorkflowRunActionButton';
import type { PendingAsyncTurn } from './turns';
import { toolPayloadFromMessage, toolCallDisplayState } from './toolCalls';
import { formatTimestamp } from './conversationLabels';
import { ApprovalInnerWorkings } from '../approvals/ApprovalDiff';
import { DataBlock } from './DataBlock';
import { RunLifecycleActions } from './ExecutionStatus';

export function ToolCallCard({
  message,
  messages,
  approvals,
  pendingMainAgentTurn,
  pendingIsStale,
  pendingTurnInterrupted,
  checkingPendingTurn,
  onCheckPendingTurn,
  onEndPendingTurn,
}: {
  message: ConversationMessage;
  messages: ConversationMessage[];
  approvals: ApprovalRequest[];
  pendingMainAgentTurn: PendingAsyncTurn | null;
  pendingIsStale: boolean;
  pendingTurnInterrupted: boolean;
  checkingPendingTurn: boolean;
  onCheckPendingTurn: () => void;
  onEndPendingTurn: () => void;
}) {
  const tool = toolPayloadFromMessage(message);
  if (!tool) {
    return null;
  }
  const displayState = toolCallDisplayState({
    message,
    messages,
    approvals,
    pendingMainAgentTurn,
    pendingIsStale,
    pendingTurnInterrupted,
  });

  return (
    <div
      className={[
        'mr-auto ml-0 max-w-3xl rounded-xl p-4 text-sm',
        displayState.label === 'No result'
          ? 'border border-amber-200 bg-amber-50 dark:border-amber-400/30 dark:bg-[linear-gradient(180deg,rgba(66,40,10,0.55)_0%,rgba(34,24,14,0.96)_100%)] dark:text-amber-50 dark:shadow-none'
          : 'border border-border bg-card text-card-foreground',
      ].join(' ')}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">
            Tool call{' '}
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {formatTimestamp(message.created_at)}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-sky-100/95">{tool.toolName}</p>
        </div>
        <Badge variant={displayState.variant}>{displayState.label}</Badge>
      </div>
      {displayState.detail ? (
        <p
          className={`mt-3 text-xs leading-5 ${
            displayState.label === 'No result'
              ? 'text-amber-800 dark:text-amber-100/90'
              : 'text-slate-600 dark:text-sky-50/95'
          }`}
        >
          {displayState.detail}
        </p>
      ) : null}
      <ApprovalInnerWorkings
        title="Call details"
        description="Open to inspect the tool id and redacted arguments."
      >
        <div className="space-y-3">
          {tool.toolId ? <DataBlock title="Tool Id" value={tool.toolId} /> : null}
          {tool.argumentsPayload ? (
            <DataBlock title="Arguments (Redacted)" value={tool.argumentsPayload} />
          ) : null}
        </div>
      </ApprovalInnerWorkings>
      {displayState.recoverable ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-2 border-amber-300 bg-white text-amber-900 hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-100 dark:hover:bg-amber-500/20"
            disabled={checkingPendingTurn}
            onClick={onCheckPendingTurn}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingPendingTurn ? 'animate-spin' : ''}`} />
            {checkingPendingTurn ? 'Checking...' : 'Check now'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-amber-300 bg-white text-amber-900 hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-100 dark:hover:bg-amber-500/20"
            onClick={onEndPendingTurn}
          >
            Stop turn
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function ToolResultCard({ message }: { message: ConversationMessage }) {
  const tool = toolPayloadFromMessage(message);
  if (!tool) {
    return null;
  }

  const resultStatus =
    isRecord(tool.rawResultPayload) && typeof tool.rawResultPayload.status === 'string'
      ? tool.rawResultPayload.status
      : null;
  const linkedWorkflowId =
    isRecord(tool.rawResultPayload) && typeof tool.rawResultPayload.workflow_id === 'string'
      ? tool.rawResultPayload.workflow_id
      : null;
  const linkedRunId =
    isRecord(tool.rawResultPayload) && typeof tool.rawResultPayload.execution_id === 'string'
      ? tool.rawResultPayload.execution_id
      : null;
  const linkedRunStatus =
    isRecord(tool.rawResultPayload) && typeof tool.rawResultPayload.status === 'string'
      ? tool.rawResultPayload.status
      : null;

  return (
    <div className="mr-auto ml-0 max-w-3xl rounded-xl border border-border bg-card p-4 text-sm text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium text-slate-900 dark:text-slate-100">
            Tool result{' '}
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {formatTimestamp(message.created_at)}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-emerald-100/95">{tool.toolName}</p>
        </div>
        <Badge variant={resultStatus === 'error' ? 'failed' : 'successful'}>
          {resultStatus || 'Completed'}
        </Badge>
      </div>
      <ApprovalInnerWorkings
        title="Result details"
        description="Open to inspect the tool id and redacted result payload."
      >
        <div className="space-y-3">
          {tool.toolId ? <DataBlock title="Tool Id" value={tool.toolId} /> : null}
          {tool.resultPayload !== null ? (
            <DataBlock title="Result (Redacted)" value={tool.resultPayload} />
          ) : null}
        </div>
      </ApprovalInnerWorkings>
      {linkedWorkflowId || linkedRunId ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {linkedWorkflowId ? (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href={`/workflows/${linkedWorkflowId}`}>Open workflow</Link>
              </Button>
              <WorkflowRunActionButton workflowId={linkedWorkflowId} label="Run workflow" />
            </>
          ) : null}
          {linkedRunId ? (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href={`/runs/${linkedRunId}`}>Open run</Link>
              </Button>
              <RunLifecycleActions
                runId={linkedRunId}
                workflowId={linkedWorkflowId}
                status={linkedRunStatus}
              />
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
