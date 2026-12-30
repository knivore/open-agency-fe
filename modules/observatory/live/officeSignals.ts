import type { Work } from './activity';
import { indexAgents } from './agentIndex';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';

export type OfficeSignals = {
  printed?: number;
  pinned?: number;
  completed: Map<string, string>;
  thinking: Set<string>;
};

export function mainAgentNeedsHelp(work: Work[], mainId: unknown) {
  return (
    typeof mainId === 'string' &&
    !!mainId &&
    work.some(
      (w) =>
        w.agentId === mainId &&
        (w.approval ||
          w.status === 'waiting for input' ||
          w.status === 'waiting for approval')
    )
  );
}

// Sample on the existing visible office clock. The first healthy snapshot after
// a gap establishes a baseline, so opening the office never prints the backlog.
export function createOfficeSignals() {
  const seen = new Map<string, number>();
  const owners = new Map<string, { id: string; at: number }>();
  const thoughts = new Map<string, number>();
  const successes = new Map<string, { run: string; at: number }>();
  let steps = new Map<string, string>();
  let last: number | undefined,
    since = 0,
    printed: number | undefined,
    pinned: number | undefined;
  return (
    work: Work[],
    recent: Work[],
    now: number,
    connected: boolean
  ): OfficeSignals => {
    const fresh =
      connected && last !== undefined && now >= last && now - last < 5000;
    last = connected ? now : undefined;
    if (!fresh) {
      since = now;
      printed = pinned = undefined;
      successes.clear();
      thoughts.clear();
      owners.clear();
      seen.clear();
    }
    // Polling can remove an execution before it appears in history.
    for (const [id, at] of seen) if (now - at > 60000) seen.delete(id);
    for (const [id, owner] of owners)
      if (now - owner.at > 60000) owners.delete(id);
    const next = new Map<string, string>();
    for (const w of work) {
      if (w.approval) {
        const key = 'approval:' + (w.reviewId || w.key);
        if (fresh && !seen.has(key)) pinned = now;
        seen.set(key, now);
        continue;
      }
      if (w.runId && w.agentId) owners.set(w.runId, { id: w.agentId, at: now });
      if (w.agentId && w.status === 'running' && !next.has(w.agentId)) {
        const step = w.key + '\n' + (w.step ?? '');
        if (fresh && steps.get(w.agentId) !== step)
          thoughts.set(w.agentId, now);
        next.set(w.agentId, step);
      }
    }
    steps = next;
    for (const r of recent) {
      if (!r.runId || r.status !== 'completed') continue;
      const key = 'done:' + r.runId;
      const ended = Date.parse(r.endedAt ?? '');
      const owner = owners.get(r.runId);
      const current = Number.isFinite(ended)
        ? ended >= since && ended <= now + 2000 && now - ended < 30000
        : !!owner;
      if (fresh && !seen.has(key) && current) {
        printed = now;
        const id =
          r.history?.find((event) => event.agent)?.agent ??
          owner?.id ??
          r.agentId;
        if (id) successes.set(id, { run: r.runId, at: now });
      }
      seen.set(key, now);
    }
    for (const [id, at] of thoughts)
      if (now - at >= 2200 || !next.has(id)) thoughts.delete(id);
    for (const [id, s] of successes)
      if (now - s.at >= 2000) successes.delete(id);
    return {
      printed:
        printed !== undefined && now - printed < 3000 ? printed : undefined,
      pinned:
        pinned !== undefined &&
        now - pinned < 3000 &&
        work.some((w) => w.approval)
          ? pinned
          : undefined,
      completed: new Map(Array.from(successes, ([id, s]) => [id, s.run])),
      thinking: new Set(thoughts.keys()),
    };
  };
}

// Draw a category, never the step itself, on the small desk displays.
function deskMode(task: Work): State['deskMode'] {
  if (
    task.approval ||
    task.status.startsWith('waiting') ||
    task.status === 'paused'
  )
    return 'wait';
  if (task.status !== 'running') return;
  const label = task.step || task.title;
  if (/review|verify|check|test|audit|validat/i.test(label)) return 'check';
  if (/draft|writ|report|summar|compos/i.test(label)) return 'write';
  return 'process';
}

export function showWork(
  states: State[],
  ids: ReadonlyMap<string, string>,
  work: Work[],
  cues?: OfficeSignals
): State[] {
  const tasks = indexAgents(work);
  const load = work.filter(
    (w) => w.runId && w.status === 'running' && !w.approval
  ).length;
  return states.map((s) => {
    const id = ids.get(s.agentId);
    const task = id && tasks.get(id);
    const atDesk = s.visit?.purpose === 'desk';
    const move = s.visit && !s.visit.reducedMotion;
    const completed = move && id && cues?.completed.get(id);
    const thinking =
      move &&
      atDesk &&
      id &&
      cues?.thinking.has(id) &&
      task &&
      task.status === 'running';
    return {
      ...s,
      deskMode: atDesk && task ? deskMode(task) : undefined,
      workload: load,
      attention: s.attention ?? (thinking ? 'thinking' : undefined),
      ...(completed && {
        taskEffectKey: completed,
        taskOutcome: 'complete' as const,
      }),
    };
  });
}
