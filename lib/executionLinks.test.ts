import { describe, it, expect } from 'vitest';
import * as links from './executionLinks';
import { toRunSessionSummary } from './api/backend/agentTransforms';
import type { ExecutionEventRecord } from '@/types/runtime';

const e = (id: string, sequence: number, execution_id = 'older'): ExecutionEventRecord => ({
  id,
  sequence,
  execution_id,
  event_type: 'task.started',
  task_id: 'check',
});
const workflow = {
  id: 'launch',
  name: 'Launch',
  versioning: { revision: 2, version: '2' },
  task_definitions: [{ id: 'check', name: 'Check', description: '' }],
};
const run = { id: 'older', workflow_id: 'launch', workflow_version_id: 'launch:v2' };
describe('pinned execution', () => {
  it('retains the version even when the catalog has advanced', () => {
    expect(toRunSessionSummary(run).workflowVersionId).toBe('launch:v2');
  });
  it('uses the authorized revision and refuses another workflow or a conflicting snapshot', () => {
    const version = {
      id: 'launch:v2',
      workflow_id: 'launch',
      revision: 2,
      version: '2',
      definition: workflow,
    };
    expect(links.recordedDefinition(run, version)).toEqual(workflow);
    expect(links.recordedDefinition(run, { ...version, workflow_id: 'else' })).toBeUndefined();
    expect(
      links.recordedDefinition(
        { ...run, metadata: { workflow_snapshot: { ...workflow, id: 'different' } } },
        version
      )
    ).toBeUndefined();
    expect(links.recordedDefinition({ ...run, metadata: { workflow_snapshot: workflow } })).toEqual(
      workflow
    );
  });
  it('isolates desk tasks and never manufactures a catalog route', () => {
    const desk = {
      id: 'd',
      workflow_id: null,
      trigger_type: 'desk_task',
      metadata: { workflow_snapshot: { ...workflow, id: 'desk-d' } },
    };
    expect(links.recordedDefinition(desk)?.id).toBe('desk-d');
    expect(links.recordedDefinition({ ...desk, id: 'another' })).toBeUndefined();
    expect(links.workflowTraceHref(desk, e('a', 1, 'd'), workflow)).toBeUndefined();
  });
  it('keeps ties, repeated steps and retries but discards duplicates and unrelated events', () => {
    expect(
      links
        .orderedEvents('older', [
          e('b', 2),
          e('z', 1),
          e('a', 2),
          e('b', 2),
          e('b', 1, 'newer'),
          e('x', 4, 'newer'),
        ])
        .map((x) => x.id)
    ).toEqual(['z', 'a', 'b']);
  });
  it('routes only verified tasks and safely encodes record IDs', () => {
    expect(links.timelineHref('a&b', 'x+2')).toBe('/runs/a%26b?evidence=timeline&event=x%2B2');
    expect(links.workflowTraceHref(run, e('x+2', 1), workflow)).toBe(
      '/workflows/launch?run=older&task=check&event=x%2B2'
    );
    expect(links.workflowTraceHref(run, e('a', 1, 'newer'), workflow)).toBeUndefined();
    expect(
      links.workflowTraceHref(run, { ...e('x', 1), task_id: 'gone' }, workflow)
    ).toBeUndefined();
    expect(links.safeRecordId('..')).toBe(false);
  });
});
