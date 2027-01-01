'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Network } from 'lucide-react';
import { FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import type { ModelAssignment, ModelCoverage, ModelCoveragePolicy } from '@/types/workflows';
import { Evidence } from './UpgradeTrials';

const modes = { off: 'Off', advisory: 'Advisory', supervised: 'Supervised' };
const scopes = {
  agency: 'All agents and workflows',
  agents: 'All agents',
  workflows: 'All workflows',
  main: 'Main Agent only',
};
const status: Record<string, string> = {
  ready: 'Local comparison',
  approved: 'Approved endpoint comparison',
  disabled: 'Disabled or inactive',
  unassigned: 'Choose a model profile',
  missing: 'Profile missing',
  excluded: 'Excluded by the local trial safety filter',
  blocked: 'Blocked by model access',
  manual: 'Manual review · endpoint tests require two eligible profiles',
  voice: 'Review speech and live audio manually',
};
const sources = {
  agent: 'Agent default',
  workflow: 'Workflow copy',
  task: 'Task override',
  preset: 'Review preset',
};
function label(row: ModelAssignment) {
  return row.workflow ? row.workflow + ' · ' + row.label : row.label;
}
function inScope(scope: ModelCoveragePolicy['scope'], row: ModelAssignment) {
  return (
    scope === 'agency' ||
    (scope === 'main' ? row.main : scope === 'agents' ? !row.workflow_id : !!row.workflow_id)
  );
}

export function AgencyModels({
  report,
  policy,
  editable,
  busy,
  localOnly,
  onChange,
}: {
  report: ModelCoverage;
  policy: ModelCoveragePolicy;
  editable: boolean;
  busy: boolean;
  localOnly: boolean;
  onChange: (policy: ModelCoveragePolicy) => void;
}) {
  const id = useId();
  const [filter, setFilter] = useState('all');
  const [inspected, inspect] = useState('');
  const rows = report.targets;
  const visible = rows.filter(
    (r) => filter === 'all' || (filter === 'agents' ? !r.workflow_id : r.workflow_id === filter)
  );
  const active =
    visible.find((r) => r.key === inspected) ??
    visible.find((r) => r.key === report.running) ??
    visible.find((r) => r.last?.verdict === 'recommend') ??
    visible[0];
  const scoped = rows.filter((r) => inScope(policy.scope, r));
  const options = report.options.filter((p) => p.grant && !localOnly);
  const recommendations = rows.filter((r) => r.last?.verdict === 'recommend');
  const ready = scoped.filter(
    (r) =>
      (r.status === 'ready' || r.status === 'approved') &&
      (policy.focus === 'auto' || policy.focus === r.key)
  );
  const wf = report.workflows.find((w) => w.workflow_id === filter);
  return (
    <section className="min-w-0 space-y-3 rounded-xl border p-3">
      <h4 className="flex items-center gap-2 font-medium">
        <Network className="size-4" aria-hidden="true" />
        Agency model coverage
      </h4>
      <div className="grid grid-cols-3 gap-1 text-xs">
        {[
          [rows.filter((r) => !r.workflow_id && r.source !== 'preset').length, 'Agents'],
          [report.workflows.length, 'Workflows'],
          [recommendations.length, 'Upgrades'],
        ].map(([n, title]) => (
          <div key={title} className="rounded-lg bg-muted px-2 py-2">
            <p className="text-base font-semibold tabular-nums">{n}</p>
            {title}
          </div>
        ))}
      </div>
      {editable ? (
        <div className="space-y-3">
          <FormField label="Model review mode" htmlFor={id + 'mode'}>
            <NativeSelect
              id={id + 'mode'}
              value={policy.mode}
              disabled={busy}
              onChange={(e) =>
                onChange({
                  ...policy,
                  mode: e.target.value as ModelCoveragePolicy['mode'],
                  profiles: [],
                })
              }
            >
              {Object.entries(modes).map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Review scope" htmlFor={id + 'scope'}>
            <NativeSelect
              id={id + 'scope'}
              value={policy.scope}
              disabled={busy}
              onChange={(e) =>
                onChange({
                  ...policy,
                  scope: e.target.value as ModelCoveragePolicy['scope'],
                  focus: 'auto',
                })
              }
            >
              {Object.entries(scopes).map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Prioritize assignment" htmlFor={id + 'focus'}>
            <NativeSelect
              id={id + 'focus'}
              value={policy.focus}
              disabled={busy}
              onChange={(e) => onChange({ ...policy, focus: e.target.value })}
            >
              <option value="auto">Rotate through eligible assignments</option>
              {policy.focus !== 'auto' && !scoped.some((r) => r.key === policy.focus) && (
                <option value={policy.focus}>Assignment unavailable</option>
              )}
              {scoped.map((row) => (
                <option key={row.key} value={row.key}>
                  {label(row)} · {row.suite}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        </div>
      ) : (
        <p>
          {modes[policy.mode]} · {scopes[policy.scope]}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {policy.mode === 'supervised'
          ? ready.length +
            ' eligible for overnight tests. ' +
            (policy.focus === 'auto' ? '' : 'Only the selected assignment will run. ') +
            'Review the results and save changes yourself.'
          : policy.mode === 'advisory'
            ? 'Inspect model fit and past evidence. Overnight tests and downloads are paused.'
            : 'Model advice and overnight tests are paused.'}
      </p>
      {policy.mode === 'supervised' && options.length > 0 && (
        <details className="rounded-lg bg-muted/40 p-2 text-xs">
          <summary className="cursor-pointer py-2 font-medium">
            Endpoint tests · {policy.profiles.length} selected
          </summary>
          <p>
            Optional. Select at least two profiles. Each comparison sends 30 synthetic requests to
            providers and may incur charges. No chats or workflow data are sent.
          </p>
          {options.map((p) => (
            <label key={p.id} className="flex min-h-11 items-center gap-2">
              <Checkbox
                aria-label={p.name}
                disabled={!editable || busy}
                checked={policy.profiles.includes(p.grant!)}
                onCheckedChange={(on) =>
                  onChange({
                    ...policy,
                    profiles:
                      on === true
                        ? [...policy.profiles, p.grant!]
                        : policy.profiles.filter((g) => g !== p.grant),
                  })
                }
              />
              {p.name}
            </label>
          ))}
        </details>
      )}
      {policy.profiles.length === 1 && (
        <p role="alert">Select another endpoint profile or clear the selection.</p>
      )}
      <div className="space-y-3 border-t pt-3">
        <FormField label="Inspect assignments" htmlFor={id + 'filter'}>
          <NativeSelect
            id={id + 'filter'}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              inspect('');
            }}
          >
            <option value="all">All assignments ({rows.length})</option>
            <option value="agents">Agents and presets</option>
            {report.workflows.map((w) => (
              <option key={w.workflow_id} value={w.workflow_id}>
                {w.name} ({w.count})
              </option>
            ))}
          </NativeSelect>
        </FormField>
        {wf && (
          <p className="text-xs">
            {wf.profiles} distinct profiles ·{' '}
            {wf.concurrency
              ? 'Up to ' + wf.concurrency + ' concurrent tasks'
              : 'Default concurrency'}
            {!!wf.weight_bytes && (
              <span className="mt-1 block">
                Known local weights · {(wf.weight_bytes / 1024 ** 3).toFixed(1)} GiB across distinct
                models, excluding context.
              </span>
            )}
            {!!wf.issues && (
              <span className="mt-1 block">
                {wf.issues} recent failed agent steps. Inspect this workflow’s runs.
              </span>
            )}
          </p>
        )}
        {active ? (
          <>
            <FormField label="Assignment" htmlFor={id + 'assignment'}>
              <NativeSelect
                id={id + 'assignment'}
                value={active.key}
                onChange={(e) => inspect(e.target.value)}
              >
                {visible.map((r) => (
                  <option value={r.key} key={r.key}>
                    {label(r)}
                    {r.last?.verdict === 'recommend' ? ' · Upgrade suggested' : ''}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <div className="space-y-1 rounded-lg bg-muted/40 p-3 text-xs">
              <p className="font-medium">{active.model || 'No assigned model'}</p>
              <p>
                {sources[active.source]} · {active.suite} · {active.kind}
              </p>
              <p>{report.running === active.key ? 'Testing now' : status[active.status]}</p>
              {active.profile_id && <p>{active.shared_workflows} workflows use this profile.</p>}
              {!!active.issues && (
                <p>
                  {active.issues} recent agent issues. Check the run history before attributing them
                  to the model.
                </p>
              )}
              <Link
                className="inline-block py-2 font-medium underline underline-offset-2"
                href={
                  active.workflow_id
                    ? '/workflows/' +
                      encodeURIComponent(active.workflow_id) +
                      (active.task_id ? '?task=' + encodeURIComponent(active.task_id) : '')
                    : active.source === 'preset'
                      ? '/models'
                      : '/agents'
                }
              >
                {active.workflow_id
                  ? 'Review workflow'
                  : active.source === 'preset'
                    ? 'Review models'
                    : 'Review agent'}
              </Link>
            </div>
            {active.last && <Evidence last={active.last} />}
          </>
        ) : (
          <p className="text-xs">No direct model assignments here.</p>
        )}
      </div>
    </section>
  );
}
