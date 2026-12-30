import { describe, it, expect } from 'vitest';
import bundled from '../layouts/publishedLayout.json';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import {
  isObservatoryRoomTransitionPoint,
  resolveObservatoryGridPath,
} from '../engine/rendering/agentBehaviorTargets';
import { createFloorSimulation, activeHandoff, directorTargets } from './simulation';
import { placeRoster } from './placement';
import { workstations } from './stations';
import { organize } from './organization';
import { advance, assignedAgent, officeActivity, type Work } from './activity';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const layout = validateObservatoryLayout(bundled).layout!;
const people = Array.from({ length: 8 }, (_, i) => ({ id: 'a_' + i, name: 'Agent ' + i }));
const { maps, ids } = placeRoster(layout, people, assets);
const tile = layout.world.grid.tileSize;
const now = Date.parse('2026-08-01T03:00:00Z');
const timestamp = new Date(now).toISOString();
const work: Work = {
  key: 'run:r',
  runId: 'r',
  title: 'Report',
  status: 'running',
  agentId: 'a_2',
  approval: false,
};
const transfer = {
  ...work,
  handoff: { from: 'a_0', to: 'a_2', timestamp, sequence: 13, completed: false },
};

describe('floor simulation', () => {
  it('uses the explicit handoff contract without retaining tool output or confusing actor names with IDs', () => {
    const event = {
      execution_id: 'r',
      event_type: 'handoff.requested',
      id: 'e',
      timestamp,
      sequence: 13,
      actor_type: 'agent',
      actor: 'Sender',
      agent_id: 'a_2',
      payload: { source_agent_id: 'a_0', target_agent_id: 'a_2', messages: ['confidential'] },
    };
    const progress = advance('r', undefined, event)!;
    expect(progress.handoff).toEqual(transfer.handoff);
    const snapshot = { id: 'r', status: 'running' as const, currentNodeId: 'n' };
    const workflow = {
      id: 'w',
      name: 'Report',
      nodes: [{ id: 'n', name: 'A', node_type: 'task', agent_id: 'a_0' }],
    };
    expect(assignedAgent(snapshot, workflow, progress)).toBe('a_2');
    expect(
      assignedAgent(
        { ...snapshot, updatedAt: new Date(now + 1000).toISOString() },
        workflow,
        progress
      )
    ).toBe('a_0');
    expect(JSON.stringify(progress)).not.toContain('confidential');
    const following = advance('r', progress, {
      ...event,
      event_type: 'task.started',
      sequence: 14,
    })!;
    const activity = officeActivity(
      people,
      [],
      [{ id: 'r', status: 'running' }],
      [],
      new Map([['r', following]])
    );
    expect(activity.work[0].handoff).toEqual(transfer.handoff);
    expect(
      advance('r', undefined, { ...event, payload: {}, agent_id: undefined })?.handoff
    ).toBeUndefined();
    expect(advance('r', undefined, { ...event, agent_id: 'a_4' })?.handoff).toBeUndefined();
    expect(activeHandoff(transfer, now + 30000)).toBeUndefined();
    expect(activeHandoff({ ...transfer, approval: true }, now)).toBeUndefined();
    expect(activeHandoff({ ...transfer, agentId: 'a_4' }, now)).toBeUndefined();
    expect(
      advance('r', following, { ...event, sequence: 15, event_type: 'handoff.completed' })?.handoff
        ?.completed
    ).toBe(true);
  });

  it('prioritizes approvals, then handoffs, without duplicating a busy agent', () => {
    const approval = { ...work, agentId: 'a_6', approval: true, key: 'approval:req' };
    expect(
      [...directorTargets([{ ...work, agentId: 'a_1' }, transfer, approval, approval], now).keys()]
    ).toEqual(['a_6', 'a_2', 'a_1']);
  });

  it('keeps the ranked event for each camera subject when another run appears first', () => {
    const review = { ...work, key: 'review', approval: true };
    expect(directorTargets([work, transfer], now).get('a_2')).toBe(transfer);
    expect(directorTargets([work, transfer, review], now).get('a_2')).toBe(review);
  });

  it('prioritizes coffee over other refreshments when the brewer is reachable', () => {
    // Use the workspace's general desk. The fallback reception desk is
    // outside the brewer's walking range and should keep its nearer choices.
    const stations = workstations(layout, assets);
    const assignments = organize([{ id: people[0].id, department: 'General' }], stations, []);
    const solo = placeRoster(layout, [people[0]], assets, { stations, assignments });
    const plan = createFloorSimulation(solo.maps[0], solo.ids, assets, tile);
    const habits = new Map([[people[0].id, { interests: ['coffee', 'tea'] }]]);
    const coffee = plan([], now, 7000, false, { habits })[0].visit?.interaction?.furniture;
    expect(coffee?.id).toBe('coffee');
    expect(coffee?.effect).toBe('steam');
  });

  for (const map of maps) {
    const plan = createFloorSimulation(map, ids, assets, tile);
    const first = ids.get(map.agents[0].id)!;
    const second = ids.get(map.agents[1].id)!;
    it('sends both partners to distinct seats at one reachable table on ' + map.id, () => {
      const states = plan(
        [
          {
            ...transfer,
            agentId: second,
            handoff: { ...transfer.handoff, from: first, to: second },
          },
        ],
        now,
        0,
        false
      );
      const pair = states.slice(0, 2);
      expect(pair.map((s) => s.visit?.purpose)).toEqual(['handoff', 'handoff']);
      expect(pair[0].targetObjectId).toBe(pair[1].targetObjectId);
      expect(pair[0].targetPoint).not.toEqual(pair[1].targetPoint);
      expect(pair[0].speechGroupKey).toBe(pair[1].speechGroupKey);
    });
    it('uses a project room for a reachable handoff and falls back safely on ' + map.id, () => {
      const allocated = map.rooms.find((r) =>
        map.objects.some((o) => o.roomId === r.id && o.runtime?.role === 'planning-surface')
      )!;
      const task = {
        ...transfer,
        agentId: second,
        handoff: { ...transfer.handoff, from: first, to: second },
        project: { floor: map.id, room: allocated.id },
      };
      const pair = plan([task], now, 0, false).slice(0, 2);
      expect(pair.map((s) => s.visit?.purpose)).toEqual(['handoff', 'handoff']);
      expect(pair[0].targetPoint).not.toEqual(pair[1].targetPoint);
      const fallback = plan(
        [{ ...task, project: { floor: 'other', room: allocated.id } }],
        now,
        0,
        false
      );
      expect(fallback[0].visit?.purpose).toBe('handoff');
      const matched = map.objects.find((o) => o.id === pair[0].targetObjectId);
      if (map === maps[0]) expect(matched?.roomId).toBe(allocated.id);
    });
    it('brings familiar colleagues together without moving a working agent on ' + map.id, () => {
      const habits = new Map([
        [first, { interests: ['table'], partner: second }],
        [second, { interests: ['read'], partner: first }],
      ]);
      const pair = plan([], now, 13000, false, { habits }).slice(0, 2);
      expect(pair[0].speechGroupKey).toMatch(/^shared:/);
      expect(pair[1].speechGroupKey).toEqual(pair[0].speechGroupKey);
      expect(pair[1].targetPoint).not.toEqual(pair[0].targetPoint);
      const working = plan([{ ...work, agentId: first }], now, 14000, false, { habits })[0];
      expect(working.visit?.purpose).toBe('desk');
      expect(working.targetPoint).toEqual(map.agents[0].position);
      expect(plan([], now, 13000, true, { habits })[0].visit?.purpose).toBe('desk');
    });
    it('uses review furniture, then returns to the assigned desk on ' + map.id, () => {
      const review = plan([{ ...work, approval: true, agentId: first }], now, 7000, false)[0];
      expect(review.status).toBe('blocked');
      expect(review.visit?.purpose).toBe('review');
      expect(review.attention).toBe('approval');
      const resumed = plan([{ ...work, agentId: first }], now, 8000, false)[0];
      expect(resumed.targetObjectId).toBe(map.agents[0].runtime?.targetObjectId);
      expect(resumed.status).toBe('working');
      expect(resumed.targetPoint).toEqual(map.agents[0].position);
    });
    it('keeps a single destination through overlapping breaks on ' + map.id, () => {
      // A released station must not change another visitor's in-progress route.
      for (const tasks of [[], [{ ...work, approval: true, agentId: first }]]) {
        const destinations = new Map<string, string | undefined>();
        for (let elapsed = 6000; elapsed < 60000; elapsed += 1000) {
          for (const state of plan(tasks, now + elapsed, elapsed, false)) {
            if (state.visit?.purpose !== 'break') continue;
            expect(state.targetObjectId).toBeTruthy();
            if (destinations.has(state.agentId)) {
              expect(state.movementKey).toBe(destinations.get(state.agentId));
            }
            destinations.set(state.agentId, state.movementKey);
          }
        }
        expect(destinations.size).toBe(map.agents.length - tasks.length);
      }
    });
    it('staggered breaks never reserve an entrance or another desk on ' + map.id, () => {
      const seen = new Set<string>();
      for (let elapsed = 0; elapsed <= 80000; elapsed += 2000) {
        const states = plan([], now, elapsed, false);
        const points = states.map((s) => JSON.stringify(s.targetPoint));
        expect(new Set(points).size).toEqual(states.length);
        states.forEach((state, index) => {
          if (state.visit?.purpose !== 'break') return;
          const point = state.targetPoint!;
          expect(map.rooms.some((room) => isObservatoryRoomTransitionPoint(room, point))).toBe(
            false
          );
          if (!seen.has(state.agentId)) {
            const route = resolveObservatoryGridPath(
              map,
              map.agents[index].position,
              point,
              assets,
              map.agents.filter((a) => a.id !== state.agentId).map((a) => a.position),
              tile
            );
            expect(route.length).toBeGreaterThan(0);
            seen.add(state.agentId);
          }
        });
      }
      expect(seen.size).toBe(map.agents.length);
    });
    it('preserves seats and approval state under reduced motion on ' + map.id, () => {
      const states = plan([{ ...work, agentId: first, approval: true }], now, 15000, true);
      expect(states.map((s) => s.targetPoint)).toEqual(map.agents.map((a) => a.position));
      expect(states[0].attention).toBe('approval');
    });
  }
  it('uses a remote exchange when no travelling guest is present', () => {
    const edge = { ...transfer, handoff: { ...transfer.handoff, from: 'a_1' } };
    for (const map of maps) {
      const plan = createFloorSimulation(map, ids, assets, tile);
      const states = plan([edge], now, 0, false);
      expect(states.filter((s) => s.visit?.purpose === 'remote')).toHaveLength(1);
      expect(states.map((s) => s.targetPoint)).toEqual(map.agents.map((a) => a.position));
      expect(plan([edge], now + 30000, 0, false).some((s) => s.speechMessage)).toBe(false);
    }
  });
  it('does not take the unrestricted builder fallback through a closed aisle', () => {
    const map = maps[0],
      from = map.agents[0].position,
      to = map.agents[1].position;
    const ring = [
      { x: from.x + 1, y: from.y },
      { x: from.x - 1, y: from.y },
      { x: from.x, y: from.y + 1 },
      { x: from.x, y: from.y - 1 },
    ];
    expect(resolveObservatoryGridPath(map, from, to, assets, ring, tile)).toEqual([]);
    expect(resolveObservatoryGridPath(map, from, to, assets, [to], tile)).toEqual([]);
  });
});
