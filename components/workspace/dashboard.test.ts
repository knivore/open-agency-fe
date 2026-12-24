import { describe, it, expect } from 'vitest';
import {
  defaultLayout,
  hour,
  initialRange,
  latestRuns,
  nextSchedules,
  readLayout,
  swapWidgets,
  timeline,
} from './dashboard';
import type { AgentRun } from '@/types/runtime';

const now = Date.UTC(2026, 11, 13, 8);
const stamp = (hours: number) => new Date(now + hours * hour).toISOString();
const run = (id: string, age: number): AgentRun => ({
  id,
  workflowId: id,
  status: 'completed',
  startedAt: stamp(-age),
  completedAt: stamp(-age + 0.5),
});

describe('Workspace activity', () => {
  it('clips long-running executions, groups repeated runs and keeps only the visible time span', () => {
    const rows = timeline(
      [
        { ...run('a', 10), status: 'running', completedAt: null },
        run('b', 12),
        run('c', 4),
        run('c', 1),
      ],
      now,
      6
    );
    expect(rows.map(([id]) => id)).toEqual(['a', 'c']);
    expect(rows[0][1][0]).toMatchObject({ left: 0, width: 100 });
    expect(rows[1][1]).toHaveLength(2);
    expect(rows[1][1][0].width).toBeCloseTo(100 / 12);
  });
  it('compares recent workflows without filling quiet periods with invented data', () => {
    const history = latestRuns(
      [
        run('b', 12),
        run('a', 2),
        run('c', 58),
        run('d', -1),
        { ...run('x', 3), workflowId: null },
        { ...run('x', 1), startedAt: 'bad' },
      ],
      now
    );
    expect(history.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(initialRange(history, now)).toBe(168);
    expect(initialRange([run('a', 2)], now)).toBe(6);
    expect(timeline([], now, 6)).toEqual([]);
  });
  it('sorts only enabled future schedules and limits the list to three', () => {
    const list = nextSchedules(
      [4, 1, 2, 3, -2, 0].map((n) => ({ id: String(n), next_fire_at: stamp(n), enabled: n !== 0 })),
      now
    );
    expect(list.map((s) => s.id)).toEqual(['1', '2', '3']);
  });
  it('adds the observatory to older layouts without losing preferences', () => {
    const saved = { order: ['next', 'overview', 'activity', 'attention'], hidden: ['next'] };
    expect(readLayout(JSON.stringify(saved))).toEqual({
      order: ['next', 'overview', 'observatory', 'activity', 'attention'],
      hidden: ['next'],
    });
  });
  it('restores layout changes and safely recovers from stale or corrupt settings', () => {
    const layout = swapWidgets({ ...defaultLayout, hidden: ['next'] }, 'overview', 'activity');
    expect(readLayout(JSON.stringify(layout))).toEqual(layout);
    expect(readLayout('bad')).toEqual(defaultLayout);
    expect(
      readLayout(
        JSON.stringify({ order: ['overview', 'overview', 'obsolete'], hidden: defaultLayout.order })
      )
    ).toEqual(defaultLayout);
  });
});
