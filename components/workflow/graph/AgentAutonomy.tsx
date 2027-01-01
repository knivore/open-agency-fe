'use client';

import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { ChevronRight, GitPullRequest, ShieldCheck, Undo2 } from 'lucide-react';
import { FormField } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import { NativeSelect } from '@/components/library/shadcn/select';
import { mainAgentMonitorApi } from '@/lib/api/backend/workflows';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import type {
  AgentHealthOverview,
  ImprovementArea,
  ImprovementCommand,
  ImprovementPolicy,
  ImprovementReceipt,
  ImprovementState,
} from '@/types/workflows';
import type { Mode } from './WorkflowInvestigation';
import { Connectivity, ReviewerBenchmark, blockedRole, eligible } from './ReviewConnectivity';

export const levels = {
  manual: 'Manual',
  assisted: 'Assisted',
  supervised: 'Supervised autonomous',
  advanced: 'Advanced autonomous',
};
const explanations = {
  manual: 'All proposals stay in the existing human review process.',
  assisted:
    'The coder drafts and tests a change. Both reviewers must agree before you can activate it.',
  supervised:
    'Automatically approve standard rules in selected categories after tests and both reviews.',
  advanced: 'Also allow automatic approval for the extended rules in selected categories.',
};
const categories: Record<ImprovementArea, string> = {
  code: 'Screen filtering code',
  skill: 'Skill selection',
  tool: 'Read-only tool discovery',
};
const states = {
  working: 'Review in progress',
  approved: 'Approved · awaiting activation',
  active: 'Active',
  dismissed: 'Dismissed',
  escalated: 'Needs investigation',
  pending: 'Needs human approval',
  superseded: 'Superseded',
  rolled_back: 'Rolled back',
  reviewed: 'Draft reviewed · human handoff',
};
type Props = {
  data: AgentHealthOverview;
  state: ImprovementState;
  owner: string;
  mode: Mode;
  configure: () => void;
  inspect?: () => void;
};
type Actions = { busy: boolean; send: (action: ImprovementCommand) => void };
const automatic = (level: ImprovementPolicy['level']) =>
  level === 'supervised' || level === 'advanced';

function Toggle({
  label,
  checked,
  change,
  disabled,
}: {
  disabled?: boolean;
  label: string;
  checked: boolean;
  change: (on: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2">
      <Checkbox
        aria-label={label}
        disabled={disabled}
        checked={checked}
        onCheckedChange={(v) => change(v === true)}
      />
      {label}
    </label>
  );
}

function Settings({
  state,
  busy,
  send,
  inspect,
}: { state: ImprovementState; inspect?: () => void } & Actions) {
  const id = useId();
  const [draft, setDraft] = useState(state.policy);
  const edit = (patch: Partial<ImprovementPolicy>) => setDraft({ ...draft, ...patch });
  const auto = automatic(draft.level);
  const ready =
    !blockedRole(state, draft) &&
    draft.coder !== draft.reviewer &&
    [draft.coder, draft.reviewer].every((key) => state.choices.some((a) => a.id === key));
  const dirty = JSON.stringify(state.policy) !== JSON.stringify(draft);
  const pending = state.latest && ['pending', 'approved', 'working'].includes(state.latest.status);
  return (
    <div className="space-y-3 text-foreground">
      <FormField
        label="Autonomy level"
        htmlFor={id + 'level'}
        description={explanations[draft.level]}
      >
        <NativeSelect
          id={id + 'level'}
          disabled={busy}
          value={draft.level}
          onChange={(e) => {
            const level = e.target.value as ImprovementPolicy['level'];
            edit({
              level,
              ...(!automatic(level) ? { activate: false, proactive: false } : {}),
              ...(level === 'manual' ? { coder: null, reviewer: null } : {}),
            });
          }}
        >
          {Object.entries(levels).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <Connectivity state={state} draft={draft} edit={edit} busy={busy} />
      {draft.level !== 'manual' && (
        <>
          <fieldset
            disabled={busy}
            className="min-w-0 space-y-3 rounded-xl border bg-background p-3"
          >
            <legend className="px-1 text-sm font-medium">Review team</legend>
            {(['coder', 'reviewer'] as const).map((role) => {
              const other = role === 'coder' ? 'reviewer' : 'coder';
              const current = draft[role];
              return (
                <FormField
                  key={role}
                  htmlFor={id + role}
                  label={role === 'coder' ? 'Coder agent' : 'Reviewer agent'}
                >
                  <NativeSelect
                    id={id + role}
                    value={current ?? ''}
                    onChange={(e) => edit({ [role]: e.target.value || null, activate: false })}
                  >
                    <option value="">Choose agent</option>
                    {current && !state.choices.some((a) => a.id === current) && (
                      <option disabled value={current}>
                        Unavailable agent
                      </option>
                    )}
                    {state.choices.map((a) => (
                      <option key={a.id} disabled={a.id === draft[other]} value={a.id}>
                        {a.name} · {a.model}
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
              );
            })}
            <p className="text-xs leading-5 text-muted-foreground">
              {ready
                ? 'The Main Agent checks the reviewer’s decision and can request a revision.'
                : 'Choose two different enabled agents with assigned models. The Main Agent gives the final review.'}
            </p>
            <Link href="/agents" className="text-primary underline underline-offset-4">
              Manage agents and their models
            </Link>
            <FormField label="Maximum attempts" htmlFor={id + 'attempts'}>
              <NativeSelect
                id={id + 'attempts'}
                value={draft.attempts}
                onChange={(e) => edit({ attempts: Number(e.target.value) })}
              >
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          </fieldset>
          {auto && (
            <fieldset disabled={busy} className="min-w-0 rounded-xl border bg-muted/40 px-3 pb-2">
              <legend className="px-1 font-medium">Automatic approval</legend>
              {(Object.keys(categories) as ImprovementArea[]).map((key) => (
                <Toggle
                  key={key}
                  label={categories[key]}
                  checked={draft.areas.includes(key)}
                  change={(on) =>
                    edit({
                      areas: on ? [...draft.areas, key] : draft.areas.filter((a) => a !== key),
                      ...(!on && key === 'code' ? { proactive: false } : {}),
                    })
                  }
                />
              ))}
              <div className="border-t pt-1">
                <Toggle
                  label="Activate approved rules for all users"
                  disabled={!eligible(state, draft)}
                  checked={draft.activate}
                  change={(activate) => edit({ activate })}
                />
                {!eligible(state, draft) && (
                  <p className="text-xs text-muted-foreground">
                    Test this reviewer in Improve before enabling activation. Nemotron requires a
                    completed comparison with Gemma.
                  </p>
                )}
                {draft.areas.includes('code') && (
                  <Toggle
                    label="Start a weather review after repeated passive screens"
                    checked={draft.proactive}
                    change={(proactive) => edit({ proactive })}
                  />
                )}
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Unselected categories need your approval. Automatic reviews use synthetic cases and
                require monitoring and self-review.
              </p>
            </fieldset>
          )}
        </>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        Only the listed rules can change. Repository writes, new grants and deployments still
        require human approval. Active rules remain until rolled back.
      </p>
      {pending && dirty && <p role="status">Saving will cancel the current review.</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          type="button"
          disabled={busy || !dirty || (draft.level !== 'manual' && !ready)}
          onClick={() => send({ action: 'configure', policy: draft })}
        >
          Save policy
        </Button>
        <Button
          size="sm"
          type="button"
          variant="outline"
          disabled={dirty || busy}
          onClick={inspect}
        >
          View reviews
        </Button>
      </div>
    </div>
  );
}

function Report({ job }: { job: ImprovementReceipt }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-muted-foreground">
        {levels[job.level]} · {formatRunDateTime(job.at)} · {job.tokens.toLocaleString()} reported
        tokens {job.elapsed_ms != null && ' · ' + (job.elapsed_ms / 1000).toFixed(1) + 's'}
      </p>
      <ol className="grid gap-2 md:grid-cols-3">
        {(['coder', 'reviewer', 'main'] as const).map((role, i) => (
          <li key={role} className="min-w-0 rounded-lg border bg-background p-3">
            <p className="text-xs text-muted-foreground">
              {i + 1}. {['Draft and test', 'Independent review', 'Counter-review'][i]}
            </p>
            <p className="font-medium wrap-anywhere">{job.team[role].name}</p>
            <p className="text-xs wrap-anywhere">{job.team[role].model}</p>
          </li>
        ))}
      </ol>
      {job.brief && (
        <div className="space-y-1 wrap-anywhere">
          <h5 className="font-medium">{job.brief.name}</h5>
          <p>{job.brief.goal}</p>
          <p>Acceptance test · {job.brief.test}</p>
          <p className="text-xs text-muted-foreground">
            Draft only. No code ran and no change was published. Verify the proposed implementation
            in the appropriate workspace before adoption.
          </p>
        </div>
      )}
      {job.reason && <p role="status">{job.reason}</p>}
      {job.rounds.map((round, i) => (
        <details key={i} open={i === job.rounds.length - 1} className="rounded-lg border p-3">
          <summary className="cursor-pointer font-medium">
            Attempt {i + 1} · {round.digest.slice(0, 10)}
          </summary>
          <code className="my-2 block rounded-md bg-muted p-2 whitespace-pre-wrap wrap-anywhere">
            {round.expression}
          </code>
          {round.verification && (
            <p className="whitespace-pre-wrap wrap-anywhere">
              Proposed tests · {round.verification}
            </p>
          )}
          <p>
            {round.checks.map((c) => c.name + ' ' + (c.passed ? 'passed' : 'failed')).join(' · ')}
          </p>
          {(['reviewer', 'main'] as const).map((role) => {
            const vote = round[role];
            return (
              vote && (
                <p key={role} className="mt-2 wrap-anywhere">
                  <strong>
                    {job.team[role].name} · {vote.decision}
                  </strong>{' '}
                  {vote.reason}
                  {vote.verified != null &&
                    (vote.verified ? ' · Verified by replay' : ' · Disputed by replay')}
                </p>
              )
            );
          })}
        </details>
      ))}
    </div>
  );
}
function Reviews({
  state,
  configure,
  busy,
  send,
}: { state: ImprovementState; configure: () => void } & Actions) {
  const id = useId();
  const [key, setKey] = useState(state.targets[0]?.id ?? '');
  const target = state.targets.find((t) => t.id === key);
  const title = (k: string) => state.targets.find((t) => t.id === k)?.title ?? k;
  const job = state.latest;
  const waiting = job && ['pending', 'approved', 'working'].includes(job.status);
  const testing = state.benchmark?.status === 'working';
  const auto =
    target &&
    automatic(state.policy.level) &&
    state.policy.areas.includes(target.area) &&
    (!target.advanced || state.policy.level === 'advanced');
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <GitPullRequest className="size-4" aria-hidden="true" />
          Delegated review
        </h3>
        <Button type="button" variant="outline" size="sm" onClick={configure}>
          {levels[state.policy.level]}
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <ReviewerBenchmark
        state={state}
        disabled={busy || Boolean(waiting)}
        run={() => send({ action: 'benchmark' })}
      />
      {state.policy.level === 'manual' ? (
        <p>Choose an autonomy level and two agents in Design to delegate a change.</p>
      ) : (
        !waiting && (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 basis-64">
                <FormField label="Change to test" htmlFor={id}>
                  <NativeSelect
                    id={id}
                    className="max-w-full"
                    value={key}
                    disabled={busy}
                    onChange={(e) => setKey(e.target.value)}
                  >
                    {state.targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.area} · {t.title}
                        {t.advanced ? ' (extended)' : ''}
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
              </div>
              <Button
                type="button"
                onClick={() => send({ action: 'start', target: key })}
                disabled={busy || testing || !target}
              >
                Start review
              </Button>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              {auto
                ? state.policy.activate
                  ? 'If all checks pass and both agents agree, this rule will activate for all users.'
                  : 'Two positive reviews and passing tests approve the rule. You activate it separately.'
                : 'After both reviews you decide whether to approve and activate the rule.'}{' '}
              Existing agent grants still apply.
            </p>
          </>
        )
      )}
      {job && (
        <div className="space-y-3 rounded-xl border bg-muted/25 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-medium">
              {job.brief ? 'Custom ' + job.brief.kind + ' draft' : title(job.target)}
            </h4>
            <span role="status" className="rounded-lg bg-background px-2 py-1 text-xs font-medium">
              {states[job.status]}
            </span>
          </div>
          <Report job={job} />
          {waiting && (
            <div className="flex flex-wrap gap-2">
              {job.status !== 'working' && (
                <Button
                  disabled={busy}
                  type="button"
                  onClick={() => send({ action: 'accept', digest: job.digest })}
                >
                  {job.status === 'pending'
                    ? 'Approve and activate for all users'
                    : 'Activate for all users'}
                </Button>
              )}
              <Button
                disabled={busy}
                type="button"
                variant="outline"
                onClick={() => send({ action: 'dismiss', digest: job.digest })}
              >
                {job.status === 'working' ? 'Cancel review' : 'Dismiss'}
              </Button>
            </div>
          )}
        </div>
      )}
      {Object.entries(state.active).map(([k, rule]) => (
        <details key={k} className="rounded-xl border p-3">
          <summary className="cursor-pointer">Active · {title(k)}</summary>
          <div className="mt-2 space-y-2 text-sm">
            <p>
              {rule.by === 'automatic' ? 'Automatic activation' : 'Administrator activation'} ·{' '}
              {formatRunDateTime(rule.at)}
            </p>
            <code className="block wrap-anywhere">{rule.expression}</code>
            <p>
              Restore built-in behavior and pause automatic requests. Any unfinished review will
              close.
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => send({ action: 'rollback', target: k, digest: rule.digest })}
            >
              <Undo2 aria-hidden="true" />
              Roll back this rule
            </Button>
          </div>
        </details>
      ))}
      {!!state.history.length && (
        <details>
          <summary className="cursor-pointer py-2 text-primary">
            Previous reviews · {state.history.length}
          </summary>
          {state.history.map((past, i) => (
            <details key={i} className="border-t py-2">
              <summary className="cursor-pointer">
                {title(past.target)} · {states[past.status]}
              </summary>
              <Report job={past} />
            </details>
          ))}
        </details>
      )}
    </div>
  );
}

export function useImprovement(
  state: ImprovementState | undefined,
  owner: string,
  workflowId: string
) {
  const client = useQueryClient();
  const queryKey = ['main-agent-health', owner, workflowId];
  return useMutation({
    retry: false,
    mutationFn: async (action: ImprovementCommand) => {
      if (!state) throw new Error('Review team unavailable');
      const updated = await mainAgentMonitorApi.updateHealth({
        workflow_id: workflowId,
        improvement: { ...action, profile_id: state.profile_id, version: state.version },
      });
      if (
        updated.workflow_id !== workflowId ||
        !updated.improvements ||
        !('version' in updated.improvements) ||
        updated.improvements.profile_id !== state.profile_id
      )
        throw new Error('Review team changed');
      return updated;
    },
    onSuccess: async (updated) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData<AgentHealthOverview>(queryKey, (current) => {
        const prev = current?.improvements,
          next = updated.improvements;
        if (prev && next && 'version' in prev && 'version' in next && prev.version > next.version)
          return current;
        return updated;
      });
    },
    onError: () => void client.invalidateQueries({ queryKey }),
  });
}

export function AgentAutonomy({ state, data, owner, mode, configure, inspect }: Props) {
  const mutation = useImprovement(state, owner, data.workflow_id);
  const actions = { busy: mutation.isPending, send: mutation.mutate };
  if (mode === 'Live')
    return (
      <div className="space-y-2">
        <p>{state.latest ? states[state.latest.status] : 'No recent delegated review'}</p>
        <p>{Object.keys(state.active).length} active rules</p>
        <Button type="button" variant="outline" onClick={inspect}>
          View reviews
        </Button>
      </div>
    );
  return (
    <div
      className={
        mode === 'Improve'
          ? 'min-w-0 space-y-3 rounded-2xl border bg-background p-4 text-sm'
          : 'min-w-0 space-y-2'
      }
    >
      {mode === 'Improve' ? (
        <Reviews state={state} configure={configure} {...actions} />
      ) : (
        <>
          <p className="flex items-center gap-1 text-xs">
            <ShieldCheck aria-hidden="true" className="size-4" />
            Policy version {state.version}
          </p>
          <Settings key={state.version} state={state} inspect={inspect} {...actions} />
        </>
      )}
      {mutation.isPending && <p role="status">Saving…</p>}
      {mutation.isSuccess && mutation.variables.action === 'configure' && (
        <p role="status">Review policy saved.</p>
      )}
      {mutation.isError && (
        <p role="alert">
          Could not save. Check the assigned agents and current version before retrying.
        </p>
      )}
    </div>
  );
}
