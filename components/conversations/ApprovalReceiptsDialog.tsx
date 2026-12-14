'use client';

import Link from 'next/link';
import {useState} from 'react';
import {useQueries, useQuery} from '@tanstack/react-query';
import {ShieldCheck} from 'lucide-react';

import {Button} from '@/components/library/shadcn/button';
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger} from '@/components/library/shadcn/dialog';
import {conversationsApi} from '@/lib/api/backend/conversations';
import type {Conversation, ConversationMessage} from '@/types/conversations';

export function ApprovalReceiptsDialog({ownerId, conversation, messages = []}: {
  ownerId: string;
  conversation?: Conversation | null;
  messages?: ConversationMessage[];
}) {
  const [open, setOpen] = useState(false);
  const conversations = useQuery({
    queryKey: ['backendConversations'],
    queryFn: () => conversationsApi.listConversations(),
    enabled: open,
  });
  const workspaceId = conversation?.workspace_id;
  // An unscoped Assistant home can show the owner’s inboxes across workspaces.
  const inboxes = (conversations.data?.items ?? []).filter((item) =>
    item.id !== conversation?.id &&
    item.created_by_user_id === ownerId &&
    item.metadata?.source === 'delegated_approval_inbox' &&
    (!workspaceId || item.workspace_id === workspaceId)
  );
  const inboxMessages = useQueries({
    queries: inboxes.map((inbox) => ({
      queryKey: ['delegatedApprovalInbox', ownerId, inbox.id],
      queryFn: () => conversationsApi.listMessages(inbox.id),
      enabled: open,
    })),
  });

  const currentSource = conversation?.metadata?.source === 'delegated_approval_inbox'
    ? 'Background workflow' : 'This conversation';
  const receipts = [
    ...(conversation?.created_by_user_id === ownerId
      ? messages.filter((message) => message.conversation_id === conversation.id)
        .map((message) => ({message, source: currentSource}))
      : []),
    ...inboxMessages.flatMap((query) =>
      (query.data?.items ?? []).map((message) => ({message, source: 'Background workflow'}))
    ),
  ].filter(({message}) => message.role === 'assistant' && message.message_type === 'approval_result' &&
    message.metadata?.source === 'delegated_approval' && message.metadata.resolved_by === 'main_agent'
  )
    .sort((left, right) => right.message.created_at.localeCompare(left.message.created_at));
  const loading = conversations.isPending || inboxMessages.some((query) => query.isPending);
  const failed = conversations.isError || inboxMessages.some((query) => query.isError);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" className="min-h-11">
          <ShieldCheck className="size-4" aria-hidden="true" />
          Approval receipts
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader className="pr-10 text-left">
          <DialogTitle>Approval receipts</DialogTitle>
          <DialogDescription>See what the Main Agent approved and why.</DialogDescription>
        </DialogHeader>
        {loading && <p role="status" className="text-sm text-muted-foreground">Loading approval receipts…</p>}
        {failed && <p role="alert" className="text-sm text-destructive">Some approval receipts could not be loaded.</p>}
        {!loading && !failed && receipts.length === 0 && (
          <p className="text-sm text-muted-foreground">No delegated approvals yet.</p>
        )}
        {receipts.length > 0 && (
          <ul className="max-h-[55dvh] divide-y overflow-y-auto">
            {receipts.map(({message, source}) => {
              const {reason, tool_name: toolName, workflow_name: workflowName} = message.content ?? {};
              return (
                <li key={message.id} className="space-y-1 py-3 text-sm">
                  <p className="font-medium">
                    {typeof toolName === 'string' ? toolName : 'Delegated approval'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Approved by Main Agent · {source}
                    {typeof workflowName === 'string' && ` · ${workflowName}`}
                    {' · '}
                    <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleString()}</time>
                  </p>
                  <p>{typeof toolName === 'string' && typeof reason === 'string' ? reason : message.plain_text}</p>
                  {message.execution_id && (
                    <Link className="inline-block underline underline-offset-4" href={`/runs/${encodeURIComponent(message.execution_id)}`}>
                      View run
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
