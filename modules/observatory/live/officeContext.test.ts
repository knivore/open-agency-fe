import { expect, it } from 'vitest';
import { officeContext } from './officeContext';
import type { OfficeActivity } from './activity';

it('follows the active agent dialog and the outdoor view on the same route', () => {
  const chatPerson = { id: 'b', name: 'Rowan' };
  const office = { people: [chatPerson], residents: [], work: [] } as unknown as OfficeActivity;
  const data = {
    office,
    floor: 'North',
    feed: 'live' as const,
    roster: [{ ...chatPerson, onBreak: true }],
  };
  const dialog = officeContext({ ...data, person: { name: 'Earlier' }, chatPerson });
  expect(dialog.summary).toMatchObject({
    selectedAgent: 'Rowan',
    selectedAgentStatus: 'On break',
  });
  const garden = officeContext({ ...data, outdoors: true });
  expect(garden.summary).toMatchObject({ outdoors: true, floorRoster: [] });
  expect(garden.description).toMatch(/outdoor/i);
  expect(JSON.stringify(garden)).not.toMatch(/North|Rowan/);
});

it('reports the selected work and current feed without copying private roster details', () => {
  const person = { id: 'a', name: 'Maya', description: 'private' };
  const job = {
    key: 'j',
    title: 'Order check',
    status: 'Awaiting approval',
    approval: true,
    agentId: 'a',
    runId: 'r',
  };
  const office = {
    people: [person],
    residents: [{ id: 'a' }],
    work: [job],
  } as OfficeActivity;
  const roster = [{ id: 'a', name: 'Maya', onBreak: false }];
  const context = officeContext({
    office,
    feed: 'delayed',
    floor: 'North',
    person,
    item: job,
    roster,
  });
  expect(context.summary).toMatchObject({
    floor: 'North',
    feed: 'delayed',
    awaitingApproval: 1,
    selectedAgent: 'Maya',
    selectedWork: 'Order check',
  });
  expect(JSON.stringify(context)).not.toContain('private');
  expect(JSON.stringify(context)).not.toContain('Idle');
  expect(
    officeContext({
      office: { ...office, work: [] },
      feed: 'live',
      floor: 'South',
      roster,
    }).summary
  ).toMatchObject({
    floor: 'South',
    feed: 'live',
    awaitingApproval: 0,
    floorRoster: [{ name: 'Maya', status: 'Idle' }],
  });
});
