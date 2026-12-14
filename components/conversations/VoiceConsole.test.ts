import { expect, it } from 'vitest';
import { consoleRoutes, spokenDestination } from './VoiceConsole';

const routes = [
  { name: 'Runs', path: '/runs', description: 'Activity' },
  { name: 'Workflows', path: '/workflows', description: 'Workflows' },
  { name: 'Agents', path: '/agents', description: 'Agents' },
];

it('limits previews and navigation to visible destinations for this mode', () => {
  const shortcuts = consoleRoutes(routes, false);
  expect(spokenDestination('Show me the activity page.', shortcuts)).toMatchObject({
    open: false,
    route: { path: '/runs' },
  });
  expect(spokenDestination('Open agents', shortcuts)).toBeUndefined();
  expect(spokenDestination('Open smart home', consoleRoutes(routes, true))).toBeUndefined();
  expect(spokenDestination('Please open agents.', consoleRoutes(routes, true))).toMatchObject({
    open: true,
    route: { path: '/agents' },
  });
  expect(spokenDestination('Do not open workflows.', shortcuts)).toBeUndefined();
});

it('opens only an unambiguous workflow by spoken name', () => {
  const workflow = { name: 'Daily briefing', id: 'briefing/1' };
  expect(spokenDestination('Open daily briefing.', routes, [workflow])?.route.path).toBe(
    '/workflows/briefing%2F1'
  );
  expect(spokenDestination('Open daily briefing.', routes, [workflow, workflow])).toBeUndefined();
  expect(spokenDestination('Open daily briefing.', [], [workflow])).toBeUndefined();
});
