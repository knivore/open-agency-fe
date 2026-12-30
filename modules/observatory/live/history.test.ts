import { describe, expect, it } from 'vitest';
import { reviewPath } from '@/components/workspace/dashboard';
import { officeActivity, advance } from './activity';
import { mergeHistory, milestone, recentWork } from './history';
import type { ApprovalRequest } from '@/types/conversations';

const request: ApprovalRequest = {
  approval_type: 'workflow_execution',
  target_type: 'execution',
  conversation_id: 'c',
  origin_message_id: 'm',
  created_at: '2026-08-01T00:00:00Z',
  updated_at: '2026-08-01T01:00:00Z',
  id: 'req/2',
  status: 'pending',
  metadata: { execution_id: 'r' },
  summary: 'Verify report',
  requested_by_agent_id: 'b',
};
const event = {
  id: 'event',
  execution_id: 'r',
  sequence: 2,
  event_type: 'handoff.requested',
  agent_id: 'b',
  payload: { source_agent_id: 'a', target_agent_id: 'b', sensitive: 'secret' },
};
describe('workflow inspection', () => {
  it('keeps bounded milestones, never prompts, tool output or foreign events', () => {
    const note = milestone(event)!;
    expect(note).toMatchObject({ agent: 'b', from: 'a', label: 'Handoff' });
    expect(JSON.stringify(note)).not.toContain('secret');
    expect(milestone({ ...event, event_type: 'agent.message.created' })).toBeUndefined();
    const items = mergeHistory(
      [note],
      Array.from({ length: 35 }, (_, sequence) => ({ ...note, sequence }))
    );
    expect(items).toHaveLength(32);
    expect(mergeHistory(items, [items[0]])).toEqual(items);
    expect(items[0].sequence).toBe(34);
    expect(advance('foreign', undefined, event)).toBeUndefined();
  });
  it('uses the terminal event time even when the completion has no actor', () => {
    const before = advance('r', undefined, {...event, timestamp:'2026-08-01T01:00:00Z'});
    const end = advance('r',before,{...event,event_type:'execution.completed',agent_id:undefined,sequence:3,timestamp:'2026-08-01T02:00:00Z'})!;
    expect(recentWork([{id:'r',status:'running'}],[],new Map([['r',end]]))[0].endedAt).toBe('2026-08-01T02:00:00Z');
  });
  it('keeps linked approvals on the matching run and routes to explicit review surfaces', () => {
    const events = new Map([['r', advance('r', undefined, event)!]]);
    const runs = [{ id: 'r', status: 'waiting_for_approval' as const }];
    const { work } = officeActivity([], [], runs, [request], events);
    expect(work.find((w) => w.key === 'run:r')).toMatchObject({
      agentId: 'b',
      reviewId: request.id,
    });
    expect(work[0]).toMatchObject({ runId: 'r', approval: true, reviewId: request.id });
    expect(reviewPath(request.id, 'r')).toBe(
      '/operations/main-agent-monitor?approval=req%2F2#approval-inbox'
    );
    expect(reviewPath(undefined, 'r')).toBe('/runs/r?evidence=approvals#run-evidence');
    events.set(
      'r',
      advance('r', events.get('r'), { ...event, event_type: 'execution.completed', sequence: 3 })!
    );
    expect(recentWork(runs, [], events)[0]).toMatchObject({
      status: 'completed',
      history: [{ label: 'Run completed' }, { label: 'Handoff' }],
    });
  });
});
