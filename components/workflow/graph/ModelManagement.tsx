'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Cpu, RefreshCw } from 'lucide-react';
import { FormField } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import { NativeSelect } from '@/components/library/shadcn/select';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import { UpgradeTrials } from './UpgradeTrials';
import { AgencyModels } from './AgencyModels';
import type { AgentHealthPatch, DiscoverySettings, ModelInventory } from '@/types/workflows';

const kinds = {
  local: 'Local',
  endpoint: 'Dedicated endpoint',
  api: 'Hosted API',
  unknown: 'Unconfirmed',
};
const roles = { main: 'Main Agent', coder: 'Coder', reviewer: 'Reviewer' };
const status = {
  live: 'Verified',
  stale: 'Last known list',
  pending: 'Awaiting check',
  paused: 'Off',
  unverified: 'Unavailable',
};
const locations = {
  auto: 'Automatic',
  workstation: 'Personal computer',
  server: 'Dedicated server',
  cloud: 'Cloud deployment',
};
const fit = {
  busy: 'Larger than free GPU memory',
  exceeds: 'Larger than one accelerator’s memory',
  test: 'Check context and workload before use',
};

function memory(mib: number | null) {
  return mib == null ? 'Unknown memory' : (mib / 1024).toFixed(1) + ' GiB';
}

export function inventoryLabel(inventory: ModelInventory) {
  if (inventory.trials?.status === 'comparing') return 'Benchmark running';
  if (inventory.trials?.status === 'downloading') return 'Downloading model';
  if (
    inventory.trials?.last?.verdict === 'recommend' ||
    inventory.coverage?.targets.some((row) => row.last?.verdict === 'recommend')
  )
    return 'Upgrade suggested';
  if (inventory.coverage?.policy.scope === 'agency')
    return inventory.coverage.targets.length + ' assignments · ' + inventory.coverage.policy.mode;
  const alerts = inventory.connections.filter(
    (c) => c.status === 'stale' || c.status === 'unverified'
  ).length;
  if (alerts) return alerts + ' checks unavailable';
  const changes = inventory.connections.reduce((n, c) => n + (c.changes || 0), 0);
  if (changes) return changes + ' model changes';
  const active = new Set(inventory.assignments.map((a) => a.kind));
  if (active.size > 1) return 'Mixed inference';
  return inventory.assignments.length ? kinds[inventory.assignments[0].kind] : 'No assignments';
}

type Command = NonNullable<AgentHealthPatch['model_management']>;

export function ModelManagement({
  inventory,
  editable,
  monitored,
  busy,
  error,
  completed,
  submit,
}: {
  inventory: ModelInventory;
  editable: boolean;
  monitored: boolean;
  busy: boolean;
  error: boolean;
  completed?: Command['action'];
  submit: (command: Command) => void;
}) {
  const id = useId();
  const { host, profile_id, version, connections, local_only } = inventory;
  const [deployment, setDeployment] = useState(inventory.deployment);
  const [nightly, setNightly] = useState(inventory.nightly);
  const [remote, setRemote] = useState(inventory.remote);
  const [trials, setTrials] = useState(inventory.trials?.policy);
  const [coverage, setCoverage] = useState(inventory.coverage?.policy);
  const dirty =
    JSON.stringify(coverage) !== JSON.stringify(inventory.coverage?.policy) ||
    JSON.stringify(trials) !== JSON.stringify(inventory.trials?.policy) ||
    deployment !== inventory.deployment ||
    nightly !== inventory.nightly ||
    remote.length !== inventory.remote.length ||
    remote.some((key) => !inventory.remote.includes(key));
  const enabled = connections.some(
    (c) => c.kind === 'local' || (!local_only && remote.includes(c.grant))
  );
  return (
    <div className="min-w-0 space-y-4 text-sm leading-5 wrap-anywhere">
      <section className="space-y-2 rounded-xl border bg-muted/30 p-3">
        <h4 className="flex items-center gap-2 font-medium">
          <Cpu className="size-4" aria-hidden="true" /> Harness runtime
        </h4>
        <p>
          {host.os} · {host.architecture}
          {host.container ? ' · Container' : ''}
        </p>
        <p className="text-xs text-muted-foreground">
          {memory(host.memory_mib)} visible to the backend
        </p>
        {host.accelerators.map((gpu, index) => (
          <div className="border-t pt-2" key={index}>
            <p>{gpu.name}</p>
            <p className="text-xs text-muted-foreground">
              {memory(gpu.total_mib)} {gpu.memory_type === 'unified' ? 'unified memory' : 'VRAM'}
              {gpu.free_mib != null && ' · ' + memory(gpu.free_mib) + ' free at check'}
            </p>
          </div>
        ))}
        {!host.accelerators.length && (
          <p className="text-xs">No accelerator visible to the backend.</p>
        )}
        {host.launcher && (
          <div className="border-t pt-2">
            <p className="font-medium">
              Docker host · {host.launcher.os} · {host.launcher.architecture}
            </p>
            {host.launcher.accelerators.map((gpu, index) => (
              <p key={index} className="text-xs">
                {gpu.name} · {memory(gpu.total_mib)}{' '}
                {gpu.memory_type === 'unified' ? 'unified memory' : 'VRAM'}
              </p>
            ))}
            <p className="text-xs text-muted-foreground">
              Reported at launch. A model server on the host may use different hardware from the
              container.
            </p>
          </div>
        )}
        {host.container && !host.launcher && (
          <p className="text-xs text-muted-foreground">
            The container may hide the host processor, GPU and memory limits.
          </p>
        )}
        {editable ? (
          <FormField
            label="Deployment"
            htmlFor={id}
            description="Tell the Main Agent where this backend runs if detection is incomplete. Permissions stay the same."
          >
            <NativeSelect
              id={id}
              value={deployment}
              disabled={busy}
              onChange={(event) =>
                setDeployment(event.target.value as DiscoverySettings['deployment'])
              }
            >
              {Object.entries(locations).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        ) : (
          <p>{locations[inventory.deployment]}</p>
        )}
      </section>
      <section className="space-y-2">
        <h4 className="font-medium">Where models run</h4>
        {inventory.assignments.map((a) => (
          <div key={a.role} className="border-b pb-2">
            <p className="text-xs text-muted-foreground">
              {roles[a.role]} · {kinds[a.kind]}
            </p>
            <p>{a.model}</p>
            {!a.permitted && <p className="text-xs">Blocked by model access or missing setup</p>}
          </div>
        ))}
        {!inventory.assignments.length && <p>No models assigned yet.</p>}
        <p className="text-xs text-muted-foreground">
          Remote models use the provider’s hardware. Local memory estimates exclude context and
          concurrent tasks.
        </p>
      </section>
      {inventory.coverage && coverage && (
        <AgencyModels
          report={inventory.coverage}
          policy={coverage}
          editable={editable}
          busy={busy}
          localOnly={local_only}
          onChange={setCoverage}
        />
      )}
      {inventory.trials && trials && coverage?.mode !== 'off' && (
        <UpgradeTrials
          report={inventory.trials}
          supervised={!coverage || coverage.mode === 'supervised'}
          policy={trials}
          onChange={setTrials}
          localOnly={local_only}
          editable={editable}
          busy={busy}
          monitored={monitored}
          nightly={nightly}
        />
      )}
      <section className="space-y-2">
        <h4 className="font-medium">Catalog checks</h4>
        {editable && (
          <label className="flex min-h-10 items-center gap-2">
            <Checkbox
              disabled={busy}
              checked={nightly}
              onCheckedChange={(value) => setNightly(value === true)}
            />
            Check nightly at {inventory.schedule}
          </label>
        )}
        {!monitored && <p>Enable workflow monitoring to run scheduled checks.</p>}
        <p className="text-xs text-muted-foreground">
          {inventory.last_check
            ? 'Last check · ' + formatRunDateTime(inventory.last_check)
            : 'No checks yet.'}{' '}
          Checks read model lists only. They never download weights or switch agents.
        </p>
        {local_only && (
          <p className="text-xs">
            Local only blocks remote checks. Change connectivity under Autonomy to allow them.
          </p>
        )}
        {connections.map((c) => (
          <div key={c.grant} className="space-y-1 rounded-xl border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{c.name}</p>
              <span className="text-xs text-muted-foreground">{kinds[c.kind]}</span>
            </div>
            {editable && c.kind !== 'local' && (
              <label className="flex min-h-10 items-center gap-2">
                <Checkbox
                  disabled={busy || local_only}
                  checked={!local_only && remote.includes(c.grant)}
                  onCheckedChange={(on) =>
                    setRemote(
                      on === true ? [...remote, c.grant] : remote.filter((x) => x !== c.grant)
                    )
                  }
                />
                Check {c.name}
              </label>
            )}
            <p className="text-xs">
              {status[c.status]}
              {c.checked ? ' · ' + c.count + ' models · ' + formatRunDateTime(c.checked) : ''}
            </p>
            {c.status === 'stale' && (
              <p className="text-xs">Refresh failed. Check the connection and try again.</p>
            )}
            {c.status === 'unverified' && (
              <p className="text-xs">
                Check credentials or confirm that the server supports listing models.
              </p>
            )}
            {c.added?.length > 0 && <p className="text-xs">New · {c.added.join(', ')}</p>}
            {c.changed?.length > 0 && <p className="text-xs">Updated · {c.changed.join(', ')}</p>}
            {c.missing?.length > 0 && (
              <p className="text-xs">No longer listed · {c.missing.join(', ')}</p>
            )}
            {c.changes > 0 && (
              <p className="text-xs text-muted-foreground">
                {c.changes} changes · Up to 12 shown per group. Test before switching.
              </p>
            )}
            {c.installed?.length > 0 && (
              <details className="text-xs">
                <summary className="cursor-pointer py-2">Installed models</summary>
                {c.installed.map((m) => (
                  <div className="border-t py-2" key={m.id}>
                    <p className="font-medium">{m.id}</p>
                    <p>
                      {memory(m.size / 1024 ** 2)} {m.quantization}
                    </p>
                    {m.fit && <p>{fit[m.fit]}</p>}
                  </div>
                ))}
              </details>
            )}
          </div>
        ))}
        {!connections.length && <p>Add a model connection to check its inventory.</p>}
        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!dirty || busy || coverage?.profiles.length === 1}
              onClick={() =>
                submit({
                  action: 'configure',
                  version,
                  profile_id,
                  nightly,
                  deployment,
                  remote: local_only ? [] : remote,
                  ...(coverage ? { coverage } : {}),
                  ...(trials
                    ? { trials: local_only ? { ...trials, public: false, budget_gib: 0 } : trials }
                    : {}),
                })
              }
            >
              Save discovery settings
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={dirty || busy || (!enabled && !trials?.enabled && !trials?.public)}
              onClick={() => submit({ action: 'refresh', version, profile_id })}
            >
              <RefreshCw className="size-4" aria-hidden="true" /> Check now
            </Button>
          </div>
        )}
        {busy && <p role="status">Updating model management…</p>}
        {error && (
          <p role="alert">Could not update. Refresh the graph and check the connections.</p>
        )}
        {!dirty && completed && (
          <p role="status">
            {completed === 'refresh'
              ? 'Checks finished. See each connection above.'
              : 'Discovery settings saved.'}
          </p>
        )}
        <Link
          className="inline-block py-2 font-medium text-primary underline underline-offset-2"
          href="/models"
        >
          Open Models
        </Link>
      </section>
    </div>
  );
}
