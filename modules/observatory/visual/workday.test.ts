import { describe, it, expect } from 'vitest';
import { office, tileFor } from './stage';
import * as day from './workday';
import { floorStates } from '../live/floorTravel';

describe('office workday', () => {
  it('rejects late ownership changes while an approval is pending and clears a terminal run', () => {
    const { send, work } = day.workflow();
    send('task.started', 'lead', 1);
    expect(work()[0]).toMatchObject({ agentId: 'lead', approval: false, status: 'running' });
    send('approval.requested', 'lead', 3);
    send('task.started', 'other', 2);
    expect(work()).toMatchObject([{ agentId: 'lead', approval: true }]);
    send('approval.granted', 'lead', 4);
    send('handoff.requested', 'other', 5, 'lead');
    expect(work()[0]).toMatchObject({
      agentId: 'other',
      approval: false,
      handoff: { from: 'lead', to: 'other', completed: false },
    });
    send('execution.completed', 'other', 6);
    expect(work()).toEqual([]);
  });
  it('recalls a visitor from an ordinary break when work starts and keeps their assigned home', () => {
    const { floor, simulate, ids, clock } = day.staff(office[0], tileFor(office[0]), 4);
    const rest = floorStates(floor, simulate, [], clock(9000), []);
    const visitor = rest.find((s) => s.visit?.purpose === 'break')!;
    const id = ids.get(visitor.agentId)!;
    const home = floor.agents.find((a) => a.id === visitor.agentId)!.position;
    expect(visitor.targetPoint).not.toEqual(home);
    const flow = day.workflow();
    flow.send('agent.step.started', id, 1);
    const recalled = floorStates(floor, simulate, flow.work(), clock(10000), []).find(
      (s) => s.agentId === visitor.agentId
    );
    expect(recalled).toMatchObject({
      targetPoint: home,
      status: 'working',
      visit: { purpose: 'desk' },
    });
  });
  it('increases real roster pressure and clears reservations on recall without modifying the source floor', () => {
    const map = office[1];
    const before = JSON.stringify(map);
    const samples = day.pressure(map, tileFor(map));
    expect(samples.map((s) => s.requested)).toEqual([4, 12, 24]);
    expect(
      samples.every((s) => s.placed === s.requested && s.home === s.placed && s.movers > 0)
    ).toBe(true);
    expect(samples.at(-1)!.overflow).toBeGreaterThan(0);
    expect(JSON.stringify(map)).toBe(before);
  });
  it('recalls a travelling guest and releases the booking after walking back to the original floor', () => {
    expect(day.recallBetween(office, tileFor(office[0]))).toEqual([
      'leaving',
      'visiting',
      'returning',
      'home',
      'released',
    ]);
  });
});
