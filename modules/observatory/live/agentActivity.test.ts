import { describe, it, expect } from 'vitest';
import { agentActivity } from './agentActivity';
import { officeActivity, workDetail, type Work } from './activity';

describe('activity for one agent', () => {
  it('attributes a queued desk task before any events and keeps its name after completion', () => {
    const run = {
      id: 'r',
      triggerType: 'desk_task',
      status: 'queued' as const,
      metadata: { agent_ids: ['ivy'], office_run_title: 'Ivy · Check the index' },
    };
    const office = officeActivity([{ id: 'ivy', name: 'Ivy' }], [], [run], [], new Map());
    expect(office.work[0]).toMatchObject({
      agentId: 'ivy', runId: 'r', title: 'Ivy · Check the index', status: 'queued',
    });
    expect(workDetail(office.work[0], 'Ivy')).toBe('Check the index');
    expect(workDetail(office.work[0], 'Ben')).toBe('Ivy · Check the index');
    expect(workDetail({ ...office.work[0], step: 'Read' }, 'Ivy')).toBe('Read');
    expect(agentActivity('ivy', [{ ...run, status: 'completed' }], [], new Map(), [])[0].title)
      .toBe('Ivy · Check the index');
  });
  it('filters by participation before limiting results and never borrows another agent’s runs', () => {
    const runs = Array.from({ length: 10 }, (_, index) => ({
      id: String(index),
      status: 'completed' as const,
      completedAt: new Date(index * 1000).toISOString(),
      metadata: { agent_ids: [index === 0 ? 'ivy' : 'ben'] },
    }));
    const items = agentActivity('ivy', runs, [], new Map(), []);
    expect(items.map((item) => item.runId)).toEqual(['0']);
  });
  it('includes both sides of a handoff but excludes other people’s steps and approval duplicates', () => {
    const run: Work = {
      key: 'run:r',
      title: 'Edit',
      runId: 'r',
      status: 'running',
      agentId: 'ben',
      approval: false,
      history: [
        { sequence: 2, agent: 'ben', label: 'Draft' },
        { sequence: 1, agent: 'ben', from: 'ivy', label: 'Handoff' },
      ],
    };
    const items = agentActivity('ivy', [], [], new Map(), [
      run,
      { ...run, key: 'approval:r', approval: true },
    ]);
    expect(items.map((item) => item.status)).toEqual(['Handoff']);
    expect(agentActivity('guest', [], [], new Map(), [run])).toEqual([]);
  });
});
