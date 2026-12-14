import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormField } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { LearningSuggestions } from '@/components/memory-app/LearningSuggestions';
import { memoriesApi } from '@/lib/api/backend/memory';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { WorkspaceDailyReviewControlPayload } from '@/types/memory';

export function WorkspaceDailyReview({ ownerId }: { ownerId: string }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const client = useQueryClient();
  const queryKey = [...queryKeys.backendMemories(), 'workspace-daily-review', ownerId, day];
  const review = useQuery({
    queryKey,
    queryFn: () => memoriesApi.workspaceDailyReview(day || undefined),
    enabled: open,
    refetchInterval: (query) => {
      if (!open) return false;
      return query.state.data?.items.some((receipt) => receipt.running) ? 2000 : 10000;
    },
  });
  const control = useMutation({
    mutationFn: (payload: WorkspaceDailyReviewControlPayload) => memoriesApi.controlWorkspaceDailyReview(payload),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  const data = review.data;

  return (
    <section className="space-y-3">
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide workspace learning review' : 'Workspace learning review'}
      </Button>
      {open && (
        <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4 text-sm">
          <FormField htmlFor="workspace-learning-review-date" label="Review date">
            <Input
              id="workspace-learning-review-date"
              type="date"
              className="w-fit"
              value={day || data?.target_date || ''}
              disabled={control.isPending}
              onChange={(event) => setDay(event.target.value)}
            />
          </FormField>
          {review.isPending && <p role="status">Loading workspace review…</p>}
          {review.isError && <p role="alert">Could not load workspace learning review.</p>}
          {control.isError && <p role="alert">Could not change the workspace review state.</p>}
          {data?.items.length === 0 && <p>No workspace learning recorded for this day.</p>}
          {data && data.items.length > 0 && (
            <p className="text-slate-600">{data.target_date} ({data.timezone})</p>
          )}
          {data && data.items.map((receipt) => (
            <section key={receipt.workspace_id ?? 'personal'} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{receipt.workspace_id ?? 'Personal workspace'}</h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={control.isPending}
                  onClick={() => control.mutate({
                    workspace_id: receipt.workspace_id,
                    target_date: data.target_date,
                    stopped: !receipt.stopped,
                  })}
                >
                  {receipt.stopped ? 'Resume review' : 'Stop review'}
                </Button>
              </div>
              {(receipt.stopped || receipt.running) && (
                <p role="status">{receipt.stopped ? (receipt.running ? 'Stopping review…' : 'Review stopped') : 'Review running'}</p>
              )}
              {receipt.queued_conversations > 0 && (
                <p role="status">Conversations queued for another pass ({receipt.queued_conversations})</p>
              )}
              {receipt.goal_monitor && (
                <div className="space-y-1 py-2">
                  <p className="font-medium">Goal monitor</p>
                  <p>
                    Goal observations scanned ({receipt.goal_monitor.scanned})
                    {receipt.goal_monitor.pending && ' · More queued'}
                  </p>
                  {receipt.goal_monitor.pending_suggestions > 0 && (
                    <p>Pending suggestions ({receipt.goal_monitor.pending_suggestions})</p>
                  )}
                  <LearningSuggestions memoryId={receipt.goal_monitor.summary_id} />
                </div>
              )}
              <ul className="divide-y divide-slate-200">
                {receipt.sources.map((source) => (
                  <li key={source.conversation_id} className="space-y-1 py-2">
                    <p className="font-medium">{source.title || 'Untitled conversation'}</p>
                    <p>Conversation events scanned ({source.messages.scanned}){source.messages.pending && ' · More queued'}</p>
                    {source.goal_monitor && (
                      <p>
                        Goal observations scanned ({source.goal_monitor.scanned})
                        {source.goal_monitor.pending && ' · More queued'}
                      </p>
                    )}
                    <p>
                      Workflow records scanned ({source.workflows.scanned})
                      {source.workflows.findings_scanned ? ' · Monitor observations (' + source.workflows.findings_scanned + ')' : ''}
                      {source.workflows.pending && ' · More queued'}
                    </p>
                    {source.standalone_workflows && (
                      <p>
                        Standalone workflow records scanned ({source.standalone_workflows.scanned})
                        {source.standalone_workflows.findings_scanned
                          ? ' · Monitor observations (' + source.standalone_workflows.findings_scanned + ')' : ''}
                        {source.standalone_workflows.pending && ' · More queued'}
                      </p>
                    )}
                    {source.pending_suggestions > 0 && <p>Pending suggestions ({source.pending_suggestions})</p>}
                    <LearningSuggestions memoryId={source.summary_id} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
