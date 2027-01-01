'use client';

import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, History, Undo2, Check } from 'lucide-react';
import { FormField } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/library/shadcn/dialog';
import { mainAgentMonitorApi } from '@/lib/api/backend/workflows';
import type {
  AgentGraphState,
  AgentGraphTrial,
  AgentHealthOverview,
  AgentPolicy,
} from '@/types/workflows';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import { capabilities } from './AgentFlow';

type Field = keyof AgentPolicy;
type Value = AgentPolicy[Field];
const yesNo: [Value, string][] = [
  [true, 'Allowed by existing permissions'],
  [false, 'Off'],
];
const fields: Record<Field, { label: string; help: string; options: [Value, string][] }> = {
  chat: {
    label: 'Screen context',
    help: 'Focused mode leaves passive screen snapshots out of independent questions. Explicit page requests and selections keep their context.',
    options: [
      ['standard', 'Standard'],
      ['focused', 'Focused'],
    ],
  },
  context: {
    label: 'Summarize after',
    help: 'An earlier limit can reduce prompt size. Existing token limits, turn boundaries and memory settings still apply.',
    options: [
      [0, 'Use the system setting'],
      [8, '8 messages'],
      [16, '16 messages'],
      [24, '24 messages'],
      [40, '40 messages'],
    ],
  },
  clarify: {
    label: 'When a detail is missing',
    help: 'Guides the next question. Answering yes never bypasses an approval.',
    options: [
      ['adaptive', 'Use judgment'],
      ['confirm', 'Confirm a likely answer'],
      ['ask', 'Ask an open question'],
    ],
  },
  main: {
    label: 'Answer style',
    help: 'Guides how the agent answers new requests. Required evidence and safety rules still apply.',
    options: [
      ['balanced', 'Balanced'],
      ['brief', 'Brief'],
      ['detailed', 'Detailed'],
    ],
  },
  tools: {
    label: 'Tool rounds per reply',
    help: 'A round can contain several calls. A stricter routing limit still wins.',
    options: [
      [0, 'Adaptive'],
      ...Array.from({ length: 8 }, (_, i): [number, string] => [i + 1, String(i + 1)]),
    ],
  },
  skills: {
    label: 'Automatic skill selection',
    help: 'Controls automatic skill and procedure matching. Explicit skill lookups remain available.',
    options: yesNo,
  },
  code: {
    label: 'Code Mode for record reads',
    help: 'Controls sandboxed read programs. Ordinary reads still use normal grants.',
    options: yesNo,
  },
  agents: {
    label: 'Automatic specialist routing',
    help: 'Allow the router to select an eligible specialist. Monitoring and explicit requests are separate.',
    options: yesNo,
  },
  workflows: {
    label: 'Workflow launch tool',
    help: 'Controls the direct workflow run tool in chat. Scheduled workflows keep their own settings.',
    options: yesNo,
  },
  learning: {
    label: 'Graph improvement',
    help: 'After two passive screen attachments, the monitor can test focused mode. Automatic mode can only adopt that change if it scores higher and all required checks pass. Nightly learning runs separately.',
    options: [
      ['off', 'Off'],
      ['review', 'Suggest for review'],
      ['automatic', 'Automatically tune screen context'],
    ],
  },
};

type Props = { data: AgentHealthOverview; graph: AgentGraphState; owner: string };
export function policyLabel(node: Field, value: Value) {
  return fields[node].options.find(([v]) => v === value)?.[1] ?? String(value);
}

function useRevision({ data, graph, owner }: Props) {
  const client = useQueryClient();
  const queryKey = ['main-agent-health', owner, data.workflow_id];
  return useMutation({
    retry: false,
    mutationFn: async ({
      action,
      nodes,
    }: {
      action: 'test' | 'apply' | 'rollback';
      nodes: Partial<AgentPolicy>;
    }) => {
      const updated = await mainAgentMonitorApi.updateHealth({
        workflow_id: data.workflow_id,
        graph: { action, revision: graph.revision, profile_id: graph.profile_id, nodes },
      });
      if (
        updated.workflow_id !== data.workflow_id ||
        updated.graph?.profile_id !== graph.profile_id
      )
        throw new Error('Active agent changed');
      return updated;
    },
    onSuccess: async (updated, { action }) => {
      // A preview belongs to this editor, never the shared live snapshot.
      if (action === 'test') return;
      await client.cancelQueries({ queryKey });
      client.setQueryData<AgentHealthOverview>(queryKey, (current) =>
        (current?.graph?.revision ?? 0) > (updated.graph?.revision ?? 0) ? current : updated
      );
    },
    onError: () => void client.invalidateQueries({ queryKey }),
  });
}
function Results({ trial }: { trial: AgentGraphTrial }) {
  return (
    <div className="space-y-1 rounded-lg border bg-background p-3 text-xs leading-5">
      <p role="status" className="font-medium">
        {trial.passed ? 'Required checks passed' : 'Required checks failed'}
      </p>
      <p>
        Screen relevance · {trial.before} → {trial.after} of {trial.cases.length} cases
      </p>
      <details>
        <summary className="cursor-pointer py-1 text-primary">See test results</summary>
        <p>Fixed policy tests use synthetic inputs. Model responses and real tools are excluded.</p>
        {trial.checks.map((check) => (
          <p key={check.id}>
            {check.title} · {check.passed ? 'Pass' : 'Fail'}
          </p>
        ))}
        {trial.cases.map((c) => (
          <p key={c.title}>
            {c.title} · {c.before ? 'Pass' : 'Miss'} → {c.after ? 'Pass' : 'Miss'}
          </p>
        ))}
      </details>
    </div>
  );
}

export function AgentNodePolicy({ node, ...props }: Props & { node: Field }) {
  const { graph, data } = props;
  const id = useId();
  const field = fields[node];
  const original = graph.nodes[node];
  const [value, setValue] = useState<Value>(original);
  const mutation = useRevision(props);
  const trial = mutation.data?.graph?.trial;
  const nodes = { [node]: value };
  if (original == null) return null;
  if (!data.can_edit)
    return (
      <p>
        {field.label} · {policyLabel(node, original)}
      </p>
    );
  return (
    <div className="space-y-2 rounded-xl border bg-muted/40 p-3 text-foreground">
      <FormField label={field.label} htmlFor={id} description={field.help}>
        <NativeSelect
          id={id}
          value={String(value)}
          disabled={mutation.isPending}
          onChange={(e) => {
            const option = field.options.find(([v]) => String(v) === e.target.value);
            if (option) {
              setValue(option[0]);
              mutation.reset();
            }
          }}
        >
          {field.options.map(([v, label]) => (
            <option key={String(v)} value={String(v)}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      {value !== original && (
        <>
          {trial && <Results trial={trial} />}
          <p className="text-xs text-muted-foreground">
            Applies to new Main Agent turns for all users.
          </p>
          <div className="flex flex-wrap gap-2">
            {trial?.passed ? (
              <Button
                type="button"
                size="sm"
                disabled={mutation.isPending}
                onClick={() => mutation.mutate({ action: 'apply', nodes })}
              >
                <Check aria-hidden="true" />
                Apply revision
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={mutation.isPending}
                onClick={() => mutation.mutate({ action: 'test', nodes })}
              >
                <FlaskConical aria-hidden="true" />
                Test change
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={mutation.isPending}
              onClick={() => {
                setValue(original);
                mutation.reset();
              }}
            >
              Discard
            </Button>
          </div>
        </>
      )}
      {mutation.isPending && <p role="status">Checking revision…</p>}
      {mutation.isError && (
        <p role="alert">The change could not be verified. Check the current revision and retry.</p>
      )}
    </div>
  );
}

export function AgentRevisions(props: Props) {
  const { data, graph } = props;
  const [open, setOpen] = useState(false);
  const [undo, setUndo] = useState(false);
  const mutation = useRevision(props);
  const latest = graph.history?.[0];
  return (
    <>
      <Button variant="outline" type="button" size="sm" onClick={() => setOpen(true)}>
        <History aria-hidden="true" />
        Revision {graph.revision}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          setUndo(false);
        }}
      >
        <DialogContent className="max-h-[86dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Graph revisions</DialogTitle>
            <DialogDescription>
              Changes to agent behavior apply on the next turn. Reverting a revision keeps automatic
              tuning paused for review.
            </DialogDescription>
          </DialogHeader>
          {!latest && <p className="text-sm">No graph edits recorded.</p>}
          {graph.history?.map((record, i) => (
            <div key={record.revision} className="space-y-2 rounded-xl border p-3 text-sm">
              <h4 className="font-medium">
                Revision {record.revision} ·{' '}
                {record.source === 'automatic'
                  ? 'Automatic'
                  : record.source === 'rollback'
                    ? 'Restored'
                    : 'Administrator'}
              </h4>
              <p className="text-xs text-muted-foreground">{formatRunDateTime(record.at)}</p>
              {record.changed.map((key) => (
                <p key={key}>
                  {capabilities[key].title} · {policyLabel(key, record.previous?.[key])} →{' '}
                  {policyLabel(key, (graph.history?.[i - 1]?.previous ?? graph.nodes)[key])}
                </p>
              ))}
              {i === 0 && data.can_edit && (
                <Button
                  variant="outline"
                  type="button"
                  disabled={mutation.isPending}
                  onClick={() =>
                    undo ? mutation.mutate({ action: 'rollback', nodes: {} }) : setUndo(true)
                  }
                >
                  <Undo2 aria-hidden="true" />
                  {undo ? 'Confirm undo for all users' : 'Undo last revision'}
                </Button>
              )}
            </div>
          ))}
          {mutation.isError && (
            <p role="alert">Could not restore this revision. Refresh before trying again.</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Recommendation(props: Props) {
  const mutation = useRevision(props);
  const candidate = props.graph.suggestion;
  if (!props.data.can_edit || !candidate) return null;
  return (
    <div className="space-y-3 rounded-xl border bg-primary/5 p-4 text-sm">
      <h4 className="font-semibold">Suggested change · Focus screen context</h4>
      <p>{candidate.reason}</p>
      <Results trial={candidate.trial} />
      <Button
        type="button"
        disabled={mutation.isPending || !candidate.trial.passed}
        onClick={() => mutation.mutate({ action: 'apply', nodes: candidate.nodes })}
      >
        Apply focused mode for all users
      </Button>
      {mutation.isError && <p role="alert">The revision changed or verification failed.</p>}
    </div>
  );
}
