'use client';

import { useId } from 'react';
import { FlaskConical, ShieldCheck } from 'lucide-react';
import { FormField } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import { NativeSelect } from '@/components/library/shadcn/select';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import type { ImprovementPolicy, ImprovementState } from '@/types/workflows';

export const modes = { local: 'Local only', hybrid: 'Hybrid', cloud: 'Cloud enabled' };
export const reviewers = {
  gemma: 'Gemma 4 12B',
  nemotron: 'Nemotron 3.5 Super',
  assigned: 'Agent default',
};

export function eligible(state: ImprovementState, policy: ImprovementPolicy) {
  const trial = state.benchmark;
  const name = policy.review_model ?? 'assigned';
  if (name === 'assigned') return true;
  return (
    trial?.status === 'completed' &&
    trial.reviewer === policy.reviewer &&
    trial.results[name]?.score === 2 &&
    trial.results.gemma?.status === 'completed'
  );
}

export function blockedRole(state: ImprovementState, draft: ImprovementPolicy) {
  const grants = draft.cloud_profiles ?? [];
  const main = state.access?.main_grant;
  if (main && (draft.connectivity !== 'cloud' || !grants.includes(main))) return 'Main Agent';
  for (const role of ['coder', 'reviewer'] as const) {
    if (role === 'reviewer' && draft.review_model && draft.review_model !== 'assigned') continue;
    const member = state.choices.find((a) => a.id === draft[role]);
    if (member?.grant && !grants.includes(member.grant)) return member.name;
  }
}

export function Connectivity({
  state,
  draft,
  edit,
  busy,
}: {
  state: ImprovementState;
  draft: ImprovementPolicy;
  edit: (patch: Partial<ImprovementPolicy>) => void;
  busy: boolean;
}) {
  const id = useId();
  const access = state.access;
  if (!access) return null;
  const mode = draft.connectivity ?? 'local';
  const grants = draft.cloud_profiles ?? [];
  const hosted = draft.nvidia && mode !== 'local';
  const blocked = blockedRole(state, draft);
  const clearNvidia = {
    nvidia: false,
    ...(draft.review_model === 'nemotron' ? { review_model: 'assigned' as const } : {}),
  };
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl border bg-muted/30 p-3">
      <legend className="flex items-center gap-1 px-1 font-medium">
        <ShieldCheck className="size-4" aria-hidden="true" /> Model access
      </legend>
      <FormField
        label="Model connectivity"
        htmlFor={id + 'mode'}
        description={
          mode === 'local'
            ? 'Use local models across this installation. Web tools have separate permissions.'
            : mode === 'hybrid'
              ? 'Keep the Main Agent local. Allow only the cloud profiles you select.'
              : 'The Main Agent can also use a selected cloud profile.'
        }
      >
        <NativeSelect
          id={id + 'mode'}
          value={mode}
          onChange={(event) => {
            const next = event.target.value as keyof typeof modes;
            edit({
              connectivity: next,
              activate: false,
              ...(next === 'local'
                ? { ...clearNvidia, cloud_profiles: [] }
                : {
                    cloud_profiles: grants.filter(
                      (g) => next === 'cloud' || g !== access.main_grant
                    ),
                  }),
            });
          }}
        >
          {Object.entries(modes).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      {mode !== 'local' && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-medium">Allowed cloud profiles</p>
          {access.remote.map((m) => (
            <label key={m.grant} className="flex min-h-9 items-center gap-2 text-sm wrap-anywhere">
              <Checkbox
                checked={grants.includes(m.grant)}
                disabled={busy || (mode === 'hybrid' && m.grant === access.main_grant)}
                aria-label={m.name + ' · ' + m.model}
                onCheckedChange={(checked) =>
                  edit({
                    activate: false,
                    cloud_profiles:
                      checked === true ? [...grants, m.grant] : grants.filter((g) => g !== m.grant),
                  })
                }
              />
              {m.name} · {m.model}
            </label>
          ))}
          {!access.remote.length && <p className="text-xs">No cloud profiles configured.</p>}
          <p className="text-xs text-muted-foreground">
            Agents using these profiles can send task content to their providers.
          </p>
          <label className="flex min-h-10 items-center gap-2 border-t pt-2 font-medium">
            <Checkbox
              aria-label="Allow NVIDIA hosted reviews"
              checked={Boolean(hosted)}
              disabled={busy || (!access.nvidia_ready && !hosted)}
              onCheckedChange={(v) =>
                edit({ activate: false, ...(v === true ? { nvidia: true } : clearNvidia) })
              }
            />
            Allow NVIDIA hosted reviews
          </label>
          <p className="text-xs leading-5 text-muted-foreground">
            {access.nvidia_ready
              ? 'Key configured. '
              : 'Set NVIDIA_API_KEY in the backend environment and recreate the backend. '}
            Nemotron receives built-in test cases and validated terms only. Custom drafts stay out
            of this service.{' '}
            <a
              href="https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline"
            >
              NVIDIA developer access
            </a>{' '}
            is for prototyping.
          </p>
        </div>
      )}
      {draft.level !== 'manual' && (
        <FormField
          label="Evaluation model"
          htmlFor={id + 'model'}
          description="Overrides the reviewer model for delegated reviews only. Unavailable models pause the review."
        >
          <NativeSelect
            id={id + 'model'}
            value={draft.review_model ?? 'assigned'}
            onChange={(event) =>
              edit({
                review_model: event.target.value as ImprovementPolicy['review_model'],
                activate: false,
              })
            }
          >
            <option value="assigned">Reviewer’s assigned model</option>
            <option value="gemma">Gemma 4 12B · local Ollama</option>
            <option value="nemotron" disabled={!hosted || !access.nvidia_ready}>
              Nemotron 3.5 Super · NVIDIA
            </option>
          </NativeSelect>
        </FormField>
      )}
      {blocked && draft.level !== 'manual' && (
        <p role="alert" className="text-xs">
          {blocked} needs an allowed model. Change its assignment or select Manual to suspend
          delegated reviews.
        </p>
      )}
    </fieldset>
  );
}

export function ReviewerBenchmark({
  state,
  disabled,
  run,
}: {
  state: ImprovementState;
  disabled: boolean;
  run: () => void;
}) {
  if (!state.access || state.policy.level === 'manual') return null;
  const trial = state.benchmark;
  const running = trial?.status === 'working';
  return (
    <section className="space-y-3 rounded-xl border bg-muted/25 p-3">
      <h4 className="flex items-center gap-2 font-semibold">
        <FlaskConical aria-hidden="true" className="size-4" /> Weather benchmark
      </h4>
      <p className="text-xs leading-5 text-muted-foreground">
        Test a correct filter and a broken one that misses forecasts. The reviewer must identify the
        first mismatch. Gemma runs locally via Ollama. Testing never activates a rule.
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={run}
        disabled={disabled || running || state.policy.activate}
      >
        {running
          ? 'Testing reviewers…'
          : state.policy.nvidia
            ? 'Compare Gemma and Nemotron'
            : 'Test local Gemma'}
      </Button>
      {state.policy.activate && (
        <p className="text-xs">Turn off automatic activation in Design to test.</p>
      )}
      {trial && (
        <div className="space-y-2">
          <p role="status" className="text-xs">
            {formatRunDateTime(trial.at)} · {trial.status}
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {Object.entries(trial.results).map(
              ([key, result]) =>
                result && (
                  <div key={key} className="min-w-0 rounded-lg border bg-background p-3">
                    <p className="font-medium wrap-anywhere">{result.model}</p>
                    <p className="my-1 text-xs text-muted-foreground">
                      {result.status === 'completed'
                        ? result.score + ' / 2 correct'
                        : 'Unavailable · retry required'}{' '}
                      · {(result.elapsed_ms / 1000).toFixed(1)}s · {result.tokens.toLocaleString()}{' '}
                      tokens
                    </p>
                    {result.cases.map((vote, index) => (
                      <details key={index} className="pt-2 text-xs">
                        <summary className="cursor-pointer">
                          {index ? 'Missed forecast' : 'Valid rule'} · {vote.decision} ·{' '}
                          {vote.verified ? 'verified' : 'disputed'}
                        </summary>
                        <p className="mt-2 wrap-anywhere">{vote.reason}</p>
                      </details>
                    ))}
                  </div>
                )
            )}
          </div>
        </div>
      )}
    </section>
  );
}
