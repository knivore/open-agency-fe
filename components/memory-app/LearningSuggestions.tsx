import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import { memoriesApi } from '@/lib/api/backend/memory';
import { queryKeys } from '@/lib/react-query/queryKeys';
import type { LearningCandidate, LearningDecision, LearningReviewResponse } from '@/types/memory';

const statusLabels: Record<LearningCandidate['status'], string> = {
  pending_review: 'Pending review',
  saved: 'Saved preference',
  drafted: 'Skill draft created',
  dismissed: 'Dismissed',
  superseded: 'Superseded',
};

export function LearningSuggestions({ memoryId, onPropose }: {
  memoryId: string;
  onPropose?: (candidate: LearningCandidate) => void;
}) {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const queryKey = [...queryKeys.backendMemories(), 'learning-candidates', memoryId];
  const review = useQuery({
    queryKey,
    queryFn: () => memoriesApi.listLearningCandidates(memoryId),
    enabled: open,
  });
  const decision = useMutation({
    mutationFn: ({
      candidate,
      action,
    }: {
      candidate: LearningCandidate;
      action: LearningDecision;
    }) =>
      memoriesApi.decideLearningCandidate(memoryId, candidate.id, {
        decision: action,
        version: candidate.version,
      }),
    onSuccess: (updated) => {
      client.setQueryData<LearningReviewResponse>(queryKey, (current) =>
        current
          ? { ...current, items: current.items.map((item) => (item.id === updated.id ? updated : item)) }
          : current
      );
      void client.invalidateQueries({ queryKey: queryKeys.backendMemories() });
      if (updated.persona_id) {
        void client.invalidateQueries({ queryKey: queryKeys.backendPersonas() });
      }
    },
  });

  return (
    <section className="mt-4 space-y-3 border-t border-border pt-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Hide learning suggestions' : 'Review learning suggestions'}
      </Button>
      {open ? (
        <div className="space-y-3">
          {review.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading suggestions…
            </p>
          ) : null}
          {review.error || decision.error ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-destructive">
                {decision.error?.message ||
                  review.error?.message ||
                  'Could not load the suggestion.'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  decision.reset();
                  void review.refetch();
                }}
              >
                Reload suggestions
              </Button>
            </div>
          ) : null}
          {review.data?.message_progress?.scanned ? (
            <p role="status" className="text-sm text-muted-foreground">
              {review.data.message_progress.scanned === 1
                ? 'Scanned 1 conversation event.'
                : 'Scanned ' + review.data.message_progress.scanned + ' conversation events.'}
              {review.data.message_progress.pending ? ' More events are queued for review.' : null}
            </p>
          ) : null}
          {review.data?.goal_progress && (
            <p role="status" className="text-sm text-muted-foreground">
              Goal observations scanned ({review.data.goal_progress.scanned})
              {review.data.goal_progress.pending && ' · More queued'}
            </p>
          )}
          {review.data?.workflow_progress?.scanned ? (
            <p role="status" className="text-sm text-muted-foreground">
              {review.data.workflow_progress.scanned === 1
                ? 'Scanned 1 workflow record.'
                : 'Scanned ' + review.data.workflow_progress.scanned + ' workflow records.'}
              {review.data.workflow_progress.findings_scanned ? ' Monitor observations (' + review.data.workflow_progress.findings_scanned + ').' : null}
              {review.data.workflow_progress.pending ? ' More records are queued for review.' : null}
            </p>
          ) : null}
          {(review.data?.workflow_sources?.length ?? 0) > 1 ? (
            <ul aria-label="Workflow review sources" className="space-y-1 text-sm text-muted-foreground">
              {review.data?.workflow_sources?.map(({ source, scanned, pending, findings_scanned }) => (
                <li key={source}>
                  {source === 'conversation' ? 'Conversation workflow runs' : 'Standalone workflow runs'}
                  {' · ' + scanned + ' scanned'}
                  {findings_scanned ? ' · Monitor observations (' + findings_scanned + ')' : ''}
                  {pending ? ' · More queued' : ''}
                </li>
              ))}
            </ul>
          ) : null}
          {review.data?.items.map((candidate) => (
            <div key={candidate.id} className="space-y-3 rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">
                  {candidate.kind === 'memory' ? 'Preference' : candidate.kind}
                </Badge>
                <Badge variant={candidate.status === 'saved' ? 'successful' : 'secondary'}>
                  {statusLabels[candidate.status]}
                </Badge>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm font-medium text-foreground">
                {candidate.proposed_change}
              </p>
              <p className="break-words text-sm text-muted-foreground">{candidate.validation}</p>
              {candidate.revises_candidate_ids?.map((id) => {
                const earlier = review.data.items.find((item) => item.id === id);
                return earlier ? (
                  <p key={id} className="break-words text-sm text-muted-foreground">
                    Earlier suggestion was “{earlier.proposed_change}” ({statusLabels[earlier.status]}).
                  </p>
                ) : null;
              })}
              {candidate.evidence.length ? (
                <div className="space-y-1 text-sm text-muted-foreground">
                  <p className="font-medium">Source evidence</p>
                  <ul className="space-y-1">
                    {candidate.evidence.map((item) => (
                      <li key={item.id} className="break-words">
                        {item.text ||
                          [item.tool_id || item.workflow_id, item.status]
                            .filter(Boolean)
                            .join(' · ') ||
                          item.id}
                        {item.type === 'goal_finding' && (
                          <span className="ml-2">
                            Goal observation · {item.category?.replaceAll('_', ' ')}
                            {item.severity && ' · ' + item.severity + ' severity'}
                          </span>
                        )}
                        {item.goal_id && (
                          <Link href={'/goals/' + encodeURIComponent(item.goal_id)} className="ml-2 underline underline-offset-2">
                            View goal
                          </Link>
                        )}
                        {item.monitor_finding ? (
                          <span className="ml-2">
                            {item.type === 'workflow_finding' ? 'Monitor observation' : 'Monitor finding'}
                            {' · ' + item.monitor_finding.category.replaceAll('_', ' ')}
                            {' · ' + item.monitor_finding.severity + ' severity'}
                          </span>
                        ) : null}
                        {item.execution_id ? (
                          <Link
                            href={'/runs/' + encodeURIComponent(item.execution_id)}
                            className="ml-2 underline underline-offset-2"
                          >
                            View workflow run
                          </Link>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {candidate.saved_memory_id ? (
                <p role="status" className="break-all text-xs text-muted-foreground">
                  Memory {candidate.saved_memory_id}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {onPropose && candidate.status === 'pending_review' && candidate.kind !== 'memory' && (
                  <Button type="button" variant="outline" size="sm" disabled={decision.isPending}
                    onClick={() => onPropose(candidate)}>
                    Propose change
                  </Button>
                )}
                {candidate.can_save ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={decision.isPending}
                    onClick={() => decision.mutate({ candidate, action: 'save' })}
                  >
                    Save preference
                  </Button>
                ) : null}
                {candidate.can_draft_skill ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={decision.isPending}
                    onClick={() => decision.mutate({ candidate, action: 'draft_skill' })}
                  >
                    Create skill draft
                  </Button>
                ) : null}
                {candidate.persona_id ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/persona/${encodeURIComponent(candidate.persona_id)}`}>
                      Review skill draft
                    </Link>
                  </Button>
                ) : null}
                {candidate.can_dismiss ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={decision.isPending}
                    onClick={() => decision.mutate({ candidate, action: 'dismiss' })}
                  >
                    Dismiss
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
