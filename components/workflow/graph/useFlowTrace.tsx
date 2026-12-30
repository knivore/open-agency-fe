import { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { useGraphMotion } from '@/lib/useGraphMotion';
import type { GraphDocument, GraphRuntimeEvent } from '@/modules/react-flow-graph/types';
import type { ReplayCursor } from '@/modules/react-flow-graph/useReplayCursor';
import { isFlow, simulationSteps, recordedTransfer } from './flowTrace';
import { runtimePayloadSummary } from './runtimePayload';

export function useFlowTrace(
  doc: GraphDocument,
  selection: string | undefined,
  jump: (id: string) => void,
  player?: ReplayCursor,
  events?: GraphRuntimeEvent[],
  design = false
) {
  const motion = useGraphMotion();
  const [open, setOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [target, setTarget] = useState('');
  const [pin, setPin] = useState('');
  const [wave, setWave] = useState<number | null>(null);
  const inputs = useMemo(() => doc.edges.filter(isFlow), [doc.edges]);
  const nodes = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc.nodes]);
  const waves = useMemo(
    () => (design && open ? simulationSteps(doc.nodes, doc.edges) : []),
    [design, open, doc]
  );
  const index = player?.position ?? 0;
  const current = events?.[index - 1];
  const transfer = recordedTransfer(current);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const { target } of inputs) map.set(target, (map.get(target) ?? 0) + 1);
    return map;
  }, [inputs]);
  const destinations = doc.nodes.filter((n) => counts.has(n.id));
  const preferred =
    destinations.find((n) => n.id === selection) ??
    [...destinations].sort((a, b) => counts.get(b.id)! - counts.get(a.id)!)[0];
  const dest = destinations.find((n) => n.id === target) ?? preferred;
  const incoming = inputs.filter((e) => e.target === dest?.id);
  const isolated = incoming.find((e) => e.id === pin);
  const paths = isolated ? [isolated] : incoming;
  const preview = open && design && wave !== null && wave < waves.length;
  const running = preview && !paused && motion;
  const waveCount = waves.length;
  useEffect(() => {
    if (!running || wave === null) return;
    const timer = window.setTimeout(() => {
      if (wave + 1 < waveCount) setWave(wave + 1);
      else setPaused(true);
    }, 1250);
    return () => window.clearTimeout(timer);
  }, [running, wave, waveCount]);
  const selected = preview ? (waves[wave] ?? []) : open ? paths.map((e) => e.id) : [];
  const active = player
    ? transfer && (!isolated || isolated.id === transfer)
      ? [transfer]
      : []
    : selected;
  const animate = motion && (player ? player.arrival > 0 : !paused && open);
  // The renderer owns the path. Only its ID and the playhead cross this boundary.
  const trace =
    player || open
      ? {
          emphasis: selected.length ? selected : active,
          moving: animate ? active : [],
          once: !!player || preview,
          token: player
            ? String(current?.metadata?.executionId) + '/' + current?.id + '/' + player.arrival
            : 'wave-' + wave,
          duration: player ? 0.88 / player.speed : 1.15,
        }
      : undefined;
  const evidence = events
    ?.slice(0, index)
    .findLast((e) => recordedTransfer(e) && paths.some((path) => path.id === e.edgeId));
  const summary =
    evidence?.payload?.input != null
      ? runtimePayloadSummary({ ...evidence, payload: { input: evidence.payload.input } })
      : null;
  const holds = new Map<string, GraphRuntimeEvent>();
  for (const e of events?.slice(0, index) ?? []) {
    const key = String(e.payload?.request_id ?? e.metadata?.taskId ?? e.nodeId ?? '');
    if (/approval.*(requested|pending|required)|waiting.*approval/i.test(e.type)) holds.set(key, e);
    if (/approv.*(granted|rejected|approved|resolved|declined|cancelled)/i.test(e.type))
      holds.delete(key);
  }
  const hold = [...holds.values()].at(-1);
  const gate =
    hold &&
    doc.nodes.find(
      (n) => n.type === 'workflow.approval' && n.data?.taskId === hold.metadata?.taskId
    );
  const toggle = (
    <Button
      type="button"
      size="sm"
      variant={open ? 'secondary' : 'outline'}
      aria-pressed={open}
      onClick={() => {
        setOpen(!open);
        setWave(null);
        setPin('');
        setTarget('');
        setPaused(false);
      }}
    >
      Trace inputs
    </Button>
  );
  const panel = open ? (
    <div className="my-2 flex flex-wrap items-center gap-2 rounded-lg border border-(--agency-shell-border) bg-(--agency-surface-raised) p-2 text-xs">
      <strong>
        {player ? 'Recorded inputs' : preview ? 'Design simulation' : 'Configured inputs'}
      </strong>
      {dest ? (
        <>
          <NativeSelect
            aria-label="Input destination"
            className="w-auto max-w-52"
            value={dest.id}
            onChange={(e) => {
              setTarget(e.target.value);
              setPin('');
              setWave(null);
              jump(e.target.value);
            }}
          >
            {destinations.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Isolate input"
            className="w-auto max-w-56"
            value={isolated?.id ?? ''}
            onChange={(e) => {
              setPin(e.target.value);
              setWave(null);
              const path = incoming.find((p) => p.id === e.target.value);
              jump(path?.source ?? dest.id);
            }}
          >
            <option value="">All {incoming.length} inputs</option>
            {incoming.map((e) => (
              <option key={e.id} value={e.id}>
                {nodes.get(e.source)?.label ?? e.source} → {dest.label}
              </option>
            ))}
          </NativeSelect>
        </>
      ) : (
        <span>No visible dependencies</span>
      )}
      {design && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!waveCount}
          onClick={() => {
            setWave(0);
            setPaused(false);
            setPin('');
          }}
        >
          Simulate design
        </Button>
      )}
      {preview && (
        <>
          <span>
            Wave {wave + 1} / {waveCount} · Stops at unresolved conditions and approvals
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setPaused(true);
              setWave((wave + 1) % waveCount);
            }}
          >
            Step
          </Button>
        </>
      )}
      {!player && motion && (
        <Button type="button" size="sm" variant="outline" onClick={() => setPaused(!paused)}>
          {paused ? 'Resume trace' : 'Pause trace'}
        </Button>
      )}
      {player && (
        <span>
          {evidence
            ? 'Transfer · ' + evidence.type + ' · ' + evidence.id
            : 'No verified transfer at this step'}
        </span>
      )}
      {hold && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!gate}
          onClick={() => gate && jump(gate.id)}
        >
          Approval pending · {String(hold.metadata?.taskId ?? 'unmapped gate')}
        </Button>
      )}
      <span className="basis-full text-muted-foreground">
        {preview
          ? 'Preview only · no actions are executed'
          : paths
              .map((e) => (nodes.get(e.source)?.label ?? e.source) + ' → ' + dest?.label)
              .join(' · ')}
        {isolated && ' · ' + (isolated.label ?? isolated.type.replace('workflow.', ''))}
        {player && (summary ? ' · ' + summary.slice(0, 120) : ' · Input value unavailable')}
      </span>
    </div>
  ) : null;
  return { trace, toggle, panel };
}
