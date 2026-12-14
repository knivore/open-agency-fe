import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormField, FormFieldGroup } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/library/shadcn/card';
import { NativeSelect } from '@/components/library/shadcn/select';
import { memoriesApi } from '@/lib/api/backend/memory';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { Conversation } from '@/types/conversations';
import type { WorkflowDefinition } from '@/types/workflows';

export function WorkflowLearningGrantPanel({
  conversations,
  workflows,
  ownerId,
}: {
  conversations: Conversation[];
  workflows: WorkflowDefinition[];
  ownerId?: string;
}) {
  const selectId = useId();
  const [conversationId, setConversationId] = useState('');
  const owned = conversations.filter(
    (conversation) => ownerId && conversation.created_by_user_id === ownerId && conversation.status === 'open'
  );
  const conversation = owned.find((item) => item.id === conversationId);

  if (!owned.length || !ownerId) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Standalone workflow learning</CardTitle>
        <CardDescription>
          Allow daily learning to review future runs you launch for one workflow. The review uses status receipts and
          stages any suggested lesson for your decision.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <FormField label="Review conversation" htmlFor={selectId}>
          <NativeSelect id={selectId} value={conversationId} onChange={(event) => setConversationId(event.target.value)}>
            <option value="">Select a conversation</option>
            {owned.map((item) => <option key={item.id} value={item.id}>{item.title || item.id}</option>)}
          </NativeSelect>
        </FormField>
        {conversation && (
          <WorkflowGrantSelection
            key={conversation.id}
            conversation={conversation}
            workflows={workflows.filter(({ metadata }) =>
              (metadata?.workspace_id ?? null) === (conversation.workspace_id ?? null) &&
              (metadata?.created_by === ownerId ||
                (Array.isArray(metadata?.owner_ids) && metadata.owner_ids.includes(ownerId)))
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}

function WorkflowGrantSelection({
  conversation,
  workflows,
}: {
  conversation: Conversation;
  workflows: WorkflowDefinition[];
}) {
  const selectId = useId();
  const queryClient = useQueryClient();
  const [workflowId, setWorkflowId] = useState('');
  const key = [...queryKeys.backendMemories(), 'learningWorkflowGrant', conversation.id];
  const grantQuery = useQuery({
    queryKey: key,
    queryFn: () => memoriesApi.getLearningWorkflowGrant(conversation.id),
  });
  const current = grantQuery.data?.grant;
  const mutation = useMutation({
    mutationFn: (workflow: string | null) => memoriesApi.setLearningWorkflowGrant(conversation.id, workflow),
    onSuccess: async (data) => {
      queryClient.setQueryData(key, data);
      setWorkflowId('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.backendMemories() });
    },
  });
  const currentName = workflows.find((item) => item.id === current?.workflow_id)?.name ?? current?.workflow_id;
  const error = mutation.error ?? grantQuery.error;
  const busy = grantQuery.isPending || mutation.isPending;
  const eligible = workflows.some((workflow) => workflow.id === workflowId);

  return (
    <div className="space-y-3">
      <p role="status" className="text-sm text-muted-foreground">
        {grantQuery.isPending ? 'Loading workflow grant…' : currentName
          ? 'Review enabled for ' + currentName
          : grantQuery.isError ? 'Workflow grant unavailable.' : 'No standalone workflow grant.'}
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
      <FormFieldGroup>
        <FormField label="Owned workflow" htmlFor={selectId}>
          <NativeSelect
            id={selectId}
            value={eligible ? workflowId : ''}
            onChange={(event) => setWorkflowId(event.target.value)}
            disabled={busy || grantQuery.isError || !workflows.length}
          >
            <option value="">{workflows.length ? 'Select a workflow' : 'No owned workflows in this workspace'}</option>
            {workflows.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </NativeSelect>
        </FormField>
      </FormFieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy || grantQuery.isError || !eligible || workflowId === current?.workflow_id}
          onClick={() => mutation.mutate(workflowId)}
        >
          {current ? 'Replace workflow grant' : 'Allow workflow review'}
        </Button>
        {current && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => mutation.mutate(null)}>
            Revoke grant
          </Button>
        )}
      </div>
    </div>
  );
}
