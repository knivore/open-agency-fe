'use client';

import { useState } from 'react';
import { Button } from '@/components/library/shadcn/button';
import { mainAgentMonitorApi } from '@/lib/api/backend/workflows';
import type { ModelCoverage } from '@/types/workflows';

function category(role: string) {
  if (/embed|vector index/i.test(role)) return 'embedding';
  if (/speech|voice|transcri/i.test(role)) return 'voice';
  if (/camera|vision|image analysis/i.test(role)) return 'vision';
  if (/review|evaluat|audit/i.test(role)) return 'review';
  if (/cod(er|ing|e)|developer|software|debug/i.test(role)) return 'coding';
  if (/research|search|news|fact.check/i.test(role)) return 'research';
  return 'assistant';
}

type AdviceProps = {
  agentId?: string;
  workflowId?: string;
  taskId?: string;
  role: string;
  current: string;
  inherited?: boolean;
  profiles: readonly { id: string; name: string }[];
  onSelect?: (id: string) => void;
};

// Fetch on demand. Unsubmitted instructions, task contents and agent names
// stay in the editor. Only a deliberate choice can change the local draft.
export function ModelAdvice({
  agentId,
  workflowId,
  taskId,
  role,
  current,
  inherited,
  profiles,
  onSelect,
}: AdviceProps) {
  const [coverage, setCoverage] = useState<ModelCoverage>();
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [previous, setPrevious] = useState<string>();
  async function check() {
    setStatus('loading');
    try {
      const result = (await mainAgentMonitorApi.getHealth()).model_management?.coverage;
      if (!result) throw Error();
      setCoverage(result);
      setStatus('idle');
    } catch {
      setCoverage(undefined);
      setStatus('error');
    }
  }
  if (!profiles.length) return null;
  const suite = category(role);
  const workflows = coverage?.targets.filter((row) => row.agent_id === agentId && row.workflow_id);
  const applicable =
    coverage?.targets.filter((r) => {
      if (
        !r.included ||
        r.profile_id !== current ||
        !agentId ||
        r.agent_id !== agentId ||
        r.source === 'preset'
      )
        return false;
      if (taskId) return r.task_id === taskId && !!workflowId && r.workflow_id === workflowId;
      return workflowId ? r.workflow_id === workflowId && r.source === 'workflow' : !r.workflow_id;
    }) ?? [];
  const target = applicable.length === 1 ? applicable[0] : undefined;
  const measured = target?.last?.verdict === 'recommend' ? target.last : null;
  const candidates =
    coverage?.options.filter((p) => p.id !== current && profiles.some((o) => o.id === p.id)) ?? [];
  const matching = candidates.filter((p) =>
    ['embedding', 'voice', 'vision'].includes(suite)
      ? p.type === suite
      : p.tools && ['assistant', 'vision'].includes(p.type)
  );
  const recommended = measured
    ? candidates.find((p) => p.id === target?.candidate_profile)
    : !current
      ? (matching.find(
          (p) =>
            p.kind === 'local' &&
            coverage?.targets.some(
              (t) => t.suite === suite && t.profile_id === p.id && t.status === 'ready'
            )
        ) ??
        matching.find((p) => p.kind === 'local') ??
        matching[0])
      : undefined;
  return (
    <div className="min-w-0 space-y-2 text-xs wrap-anywhere">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={status === 'loading'}
        onClick={check}
      >
        {status === 'loading' ? 'Checking models…' : 'Get model advice'}
      </Button>
      {status === 'error' && (
        <p role="alert">Model advice is unavailable. Check administrator access.</p>
      )}
      {coverage && (
        <div className="space-y-2 rounded-lg border bg-muted/30 p-3" role="status">
          {coverage.policy.mode === 'off' ? (
            <p>Model review is off in the Main Agent graph.</p>
          ) : (
            <>
              {measured ? (
                <p>
                  <strong>{measured.candidate.name}</strong> passed {measured.candidate.passes}/
                  {measured.candidate.total} checks. Median {measured.candidate.median_ms} ms
                  against {measured.baseline.median_ms} ms. Review the benchmark before saving.
                </p>
              ) : recommended ? (
                <p>
                  <strong>{recommended.name}</strong> · {recommended.kind} · {suite} fit based on
                  profile capabilities. No comparative result yet.
                </p>
              ) : target?.last ? (
                <p>Keep the current model based on its last {target.suite} comparison.</p>
              ) : (
                <p>
                  {current
                    ? 'No verified upgrade for this assignment. Review its test coverage in the Main Agent graph.'
                    : 'No matching profile available. Review model access and capabilities.'}
                </p>
              )}
              {target && (
                <p>
                  {target.shared_workflows} workflows use this profile. This choice updates only the
                  current draft.
                </p>
              )}
              {!workflowId && !taskId && !!workflows?.length && (
                <p>Saved workflow copies retain their own model choices.</p>
              )}
              {recommended && onSelect && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setPrevious(inherited ? '' : current);
                    onSelect(recommended.id);
                  }}
                >
                  Use in draft
                </Button>
              )}
              {previous !== undefined && onSelect && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onSelect(previous);
                    setPrevious(undefined);
                  }}
                >
                  Undo suggestion
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
