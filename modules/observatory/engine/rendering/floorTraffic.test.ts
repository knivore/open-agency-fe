import { describe, it, expect, vi } from 'vitest';
import type { ObservatoryAgentVisualState as State } from './agentVisualState';
import type { ObservatoryMap } from '../world/layoutTypes';
import * as traffic from './floorTraffic';

const point = (x: number, y = 4) => ({ x, y });
const map: ObservatoryMap = {
  id: 'test',
  name: 'Test',
  size: { width: 10, height: 9 },
  defaultFloorAssetId: '',
  rooms: [{ id: 'a', name: 'A', kind: 'workspace', bounds: { x: 0, y: 0, width: 10, height: 9 } }],
  objects: [],
  agents: ['a', 'b', 'c', 'd'].map((id, i) => ({
    id,
    name: id,
    status: 'idle',
    assetId: 'human:atlas',
    position: point(1 + i, 6),
  })),
};
function request(
  agentId: string,
  x = 5,
  speechGroupKey?: string,
  purpose: NonNullable<State['visit']>['purpose'] = 'break'
): State {
  return {
    agentId,
    movementKey: agentId + purpose + x,
    speechGroupKey,
    speechKey: 'hello',
    speechMessage: 'Hello',
    targetPoint: point(x),
    visit: {
      purpose,
      reducedMotion: false,
      interaction: {
        point: point(x),
        objectId: 'table',
        seatId: 'chair-' + x,
        offsetPx: point(0, 0),
        direction: 'up',
        action: 'idle',
      },
    },
  };
}
function setup(floor = map) {
  const positions = new Map(map.agents.map((a) => [a.id, a.position]));
  const office = {
    syncTravellers: vi.fn(),
    applyAgentVisualStates: vi.fn(),
    settledTile: (id: string) => positions.get(id),
    landingFree: (p: ReturnType<typeof point>) => !!p,
  };
  const flow = traffic.createFloorTraffic(floor, 48, office);
  const apply = (...states: State[]) => flow.apply(states);
  return { apply, office, positions };
}
describe('floor traffic', () => {
  it('holds a whole group without showing its dialogue and keeps arrival order across reordered pulses', () => {
    const { apply, office } = setup();
    const a = request('a'),
      b = request('b', 5, 'pair'),
      c = request('c', 6, 'pair'),
      d = request('d');
    expect(apply(a, b, c).waiting).toEqual(['b', 'c']);
    expect(office.syncTravellers).toHaveBeenCalledWith([a, b, c]);
    const waiting = office.applyAgentVisualStates.mock.calls[0][0][1];
    expect(waiting.targetPoint).toEqual(map.agents[1].position);
    expect(waiting.speechKey).toBeUndefined();
    expect(waiting.visit.interaction).toBeUndefined();
    expect(apply(d, c, b, a).waiting.sort()).toEqual(['b', 'c', 'd']);
    expect(apply(d, b, c).waiting).toEqual(['d']);
    expect(apply(d).waiting).toEqual([]);
    expect(b.speechMessage).toBe('Hello');
  });
  it('reserves a prop from different sides and lets work preempt idle activity, without reviving a cancelled request', () => {
    const { apply } = setup();
    const a = request('a'),
      b = request('b', 6),
      review = request('c', 5, undefined, 'review');
    for (const s of [a, b, review]) s.visit!.interaction!.propId = 'kettle';
    expect(apply(a, b).waiting).toEqual(['b']);
    expect(apply(a, b, review).waiting).toEqual(['a', 'b']);
    expect(apply(b, review).waiting).toEqual(['b']);
    expect(apply(a, b).waiting).toEqual(['a']);
    expect(apply({ ...a, visit: { purpose: 'desk', reducedMotion: true } }).waiting).toEqual([]);
    expect(apply(a, b).waiting).toEqual(['b']);
  });
  it('allows separate cushions but waits for the last occupant to get up', () => {
    const { apply, positions } = setup();
    const a = request('a'),
      b = request('b', 6);
    for (const s of [a, b])
      Object.assign(s.visit!.interaction!, {
        seatId: 'sofa',
        cushionPx: point(s.targetPoint!.x * 48, 200),
      });
    expect(apply(a, b).waiting).toEqual([]);
    positions.set('a', point(5));
    expect(apply(request('a', 1, undefined, 'desk'), request('c')).waiting).toEqual(['c']);
    positions.delete('a');
    expect(apply(request('c')).waiting).toEqual([]);
  });
  it('uses a clear side step after repeated stalls, then cancels immediately on recall', () => {
    const { apply, positions, office } = setup();
    positions.set('a', point(2));
    positions.set('b', point(3));
    const go = request('a', 6),
      block = request('b', 3, undefined, 'desk');
    expect(apply(go, block).detours).toEqual([]);
    apply(go, block);
    expect(apply(go, block).detours).toEqual(['a']);
    const step = office.applyAgentVisualStates.mock.calls.at(-1)![0][0];
    expect(step.targetPoint.x).toBe(2);
    expect(Math.abs(step.targetPoint.y - 4)).toBe(1);
    expect(step.speechMessage).toBeUndefined();
    const recall = request('a', 1, undefined, 'desk');
    expect(apply(recall, block).detours).toEqual([]);
    expect(office.applyAgentVisualStates.mock.calls.at(-1)![0][0]).toEqual(recall);
  });
  it('avoids an in-flight first stride but keeps a clear route, a stair transfer or reduced motion untouched', () => {
    const { apply, positions, office } = setup();
    positions.set('a', point(2));
    const state = request('a', 6);
    for (let k = 0; k < 3; k++) expect(apply(state).detours).toEqual([]);
    office.landingFree = (p: ReturnType<typeof point>) => p.x !== 3 || p.y !== 4;
    apply(state);
    apply(state);
    expect(apply(state).detours).toEqual(['a']);
    for (const visit of [
      { purpose: 'stairs', reducedMotion: false },
      { purpose: 'desk', reducedMotion: true },
    ] as const) {
      for (let k = 0; k < 4; k++) expect(apply({ ...state, visit }).detours).toEqual([]);
    }
  });
  it('treats distinct approaches to one chair as the same place and keeps a waiting guest off the landing', () => {
    const { apply, positions, office } = setup({
      ...map,
      stairs: [
        {
          x: 1,
          y: 3,
          width: 1,
          entry: point(1, 3),
          exit: point(1, 3),
          step: 1,
          destination: 'up',
          level: 2,
        },
      ],
    });
    const guest = request('guest', 6);
    guest.visit!.interaction!.seatId = 'chair-5';
    positions.set('guest', point(1));
    guest.entry = { ...map.agents[0], id: 'guest', position: point(1) };
    expect(apply(request('a'), guest).waiting).toEqual(['guest']);
    const held = office.applyAgentVisualStates.mock.calls[0][0][1];
    expect(held.targetPoint).not.toEqual(point(1));
    expect(held.targetPoint).not.toEqual(point(6));
    expect(held.speechMessage).toBeUndefined();
  });
  it('waits for every participant before showing shared conversation and group props', () => {
    const { apply, positions, office } = setup();
    positions.set('a', point(2));
    positions.set('b', point(3));
    positions.set('c', point(7));
    positions.set('d', point(8));
    const states = [
      request('a', 6, 'party'),
      request('b', 3, undefined, 'desk'),
      request('c', 7, 'party'),
      request('d', 8, 'party'),
    ];
    apply(...states);
    apply(...states);
    expect(apply(...states).detours).toEqual(['a']);
    const sent: State[] = office.applyAgentVisualStates.mock.calls.at(-1)![0];
    // A group key alone can enable table decorations when two people are ready.
    expect(sent.some((s) => s.speechGroupKey === 'party')).toBe(false);
    expect(sent[2].speechMessage).toBeUndefined();
    positions.set('a', point(6));
    apply(...states);
    expect(office.applyAgentVisualStates.mock.calls.at(-1)![0]).toEqual(states);
  });
  it('releases the old prop when an agent changes activities at the same counter', () => {
    const { apply, positions } = setup();
    const a = request('a');
    const b = request('b', 7);
    a.visit!.interaction!.propId = b.visit!.interaction!.propId = 'cup';
    positions.set('a', point(5));
    apply(a);
    const kettle = request('a');
    kettle.visit!.interaction!.propId = 'kettle';
    apply(kettle);
    expect(apply(kettle, b).waiting).toEqual([]);
  });
});
