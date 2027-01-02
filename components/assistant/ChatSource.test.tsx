import { expect, it } from 'vitest';
import { chatSource } from './ChatSource';

it('rebuilds a source from identifiers without importing untrusted routes, content or decisions', () => {
  const source = chatSource({
    runId: 'r&1',
    eventId: 'e+2',
    href: 'https://example.test',
    payload: 'private',
    approvalRequestId: 'approve',
  });
  expect(source?.route).toBe('/runs/r%261?evidence=timeline&event=e%2B2');
  expect(source?.selection).toEqual({ runId: 'r&1', eventId: 'e+2' });
  expect(JSON.stringify(source)).not.toMatch(/private|example.test|approve/);
  expect(chatSource({ workflowId: 'a b', taskId: 't?1' })?.route).toBe(
    '/workflows/a%20b?task=t%3F1'
  );
  for (const input of [
    undefined,
    { runId: '../admin', eventId: 'e' },
    { runId: 'r' },
    { workflowId: 'w', taskId: '' },
  ])
    expect(chatSource(input)).toBeUndefined();
});
