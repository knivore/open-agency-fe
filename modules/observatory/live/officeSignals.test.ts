import { describe, it, expect } from 'vitest';
import {
  createOfficeSignals,
  showWork,
  mainAgentNeedsHelp,
} from './officeSignals';
import type { Work } from './activity';

const job: Work = {
  key: 'run:r',
  runId: 'r',
  agentId: 'a',
  title: 'Research',
  step: 'Check sources',
  status: 'running',
  approval: false,
};
const done: Work = {
  ...job,
  status: 'completed',
  endedAt: new Date(10200).toISOString(),
};
const ask: Work = {
  ...job,
  key: 'approval:1',
  approval: true,
  reviewId: '1',
  status: 'Awaiting approval',
};
describe('Office event cues', () => {
  it('only prints fresh successes once, attributing them to the last known worker', () => {
    const tick = createOfficeSignals();
    const old = { ...done, key: 'run:old', runId: 'old' };
    expect(tick([job], [old], 10000, true).printed).toBeUndefined();
    const pulse = tick([], [{ ...done, agentId: undefined }, old], 11000, true);
    expect(pulse.printed).toBe(11000);
    expect(pulse.completed.get('a')).toBe('r');
    expect(tick([], [done], 12000, true).printed).toBe(11000);
    expect(tick([], [done], 16000, true).printed).toBeUndefined();
    expect(tick([], [], 17000, true).printed).toBeUndefined();
    expect(tick([], [done], 18000, true).printed).toBeUndefined();
  });
  it('suppresses failure, stale history, gaps, reconnects and loading', () => {
    for (const status of ['failed', 'cancelled', 'completed']) {
      const tick = createOfficeSignals();
      tick([job], [], 10000, true);
      expect(
        tick(
          [],
          [
            {
              ...done,
              status,
              endedAt:
                status === 'completed'
                  ? new Date(9000).toISOString()
                  : done.endedAt,
            },
          ],
          11000,
          true
        ).printed
      ).toBeUndefined();
    }
    for (const gap of [false, true]) {
      const tick = createOfficeSignals();
      tick([job], [], 10000, true);
      tick([], [], gap ? 40000 : 11000, gap);
      expect(
        tick([], [done], gap ? 41000 : 12000, true).printed
      ).toBeUndefined();
    }
  });
  it('pins a new request once and only signals the responsible main agent', () => {
    const tick = createOfficeSignals();
    expect(tick([ask], [], 10000, true).pinned).toBeUndefined();
    const second = { ...ask, key: 'approval:2', reviewId: '2' };
    expect(tick([ask, second], [], 11000, true).pinned).toBe(11000);
    expect(tick([second, ask], [], 12000, true).pinned).toBe(11000);
    expect(mainAgentNeedsHelp([ask], 'b')).toBe(false);
    expect(mainAgentNeedsHelp([ask], 'a')).toBe(true);
    expect(mainAgentNeedsHelp([job], 'a')).toBe(false);
    expect(
      mainAgentNeedsHelp([{ ...job, status: 'waiting for input' }], 'a')
    ).toBe(true);
  });
  it('distinguishes work at a desk from meetings and stops motion on request', () => {
    const tick = createOfficeSignals();
    const ids = new Map([['sprite', 'a']]);
    const state = {
      agentId: 'sprite',
      status: 'working',
      visit: { purpose: 'desk', reducedMotion: false },
    } as const;
    tick([], [], 10000, true);
    const signals = tick([job], [], 11000, true);
    const [desk, meeting, still] = showWork(
      [
        state,
        { ...state, visit: { ...state.visit, purpose: 'handoff' } },
        { ...state, visit: { ...state.visit, reducedMotion: true } },
      ],
      ids,
      [job],
      signals
    );
    expect(desk.deskMode).toBe('check');
    expect(desk.attention).toBe('thinking');
    expect(meeting.deskMode).toBeUndefined();
    expect(still.attention).toBeUndefined();
    expect(
      showWork([state], ids, [job], tick([job], [], 17000, true))[0].attention
    ).toBeUndefined();
    expect(
      showWork([state], ids, [{ ...job, step: 'Write report' }], signals)[0]
        .deskMode
    ).toBe('write');
  });
});
