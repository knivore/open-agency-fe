import { expect, it } from 'vitest';
import {
  fit,
  dismissInsight,
  pageRoutes,
  topWindow,
  updateWindows,
  windowCommand,
  voiceControlCommand,
  windowReceipt,
  type PageWindow,
} from './voiceWindowState';

const routes = pageRoutes([
  { name: 'Workflows', path: '/workflows', description: '' },
  { name: 'Runs', path: '/runs', description: '' },
  { name: 'Assistant', path: '/assistant', description: '' },
]);
const size = { width: 1240, height: 720 };

it('opens read-only details only on a direct request', () => {
  const request = (text: string) => voiceControlCommand(text, 'Nova');
  expect(request('Hey Nova, show me the latest handoff.')).toEqual({
    kind: 'handoff',
  });
  expect(request('Show progress')).toEqual({ kind: 'progress' });
  expect(request('Show the lesson')).toEqual({ kind: 'result' });
  expect(request('Show Léa Chen’s work')).toEqual({
    kind: 'agent',
    name: 'léa chen',
  });
  expect(dismissInsight('Hey Nova, close this window.', 'Nova')).toBe(true);
  expect(dismissInsight('Do not close this window.', 'Nova')).toBe(false);
  expect(dismissInsight('Close all windows', 'Nova')).toBe(false);
  for (const text of [
    'Do not show the handoff',
    'Say "show progress"',
    'Show progress and approve',
    'Ask Mira to send it',
    'Show the workflow',
  ]) {
    expect(request(text)).toBeUndefined();
  }
});

it('accepts explicit voice controls and refuses negated or quoted instructions', () => {
  expect(voiceControlCommand('Hey Nova, go to standby.', 'Nova')).toBe(
    'standby'
  );
  expect(voiceControlCommand('Turn voice off please!', 'Nova')).toBe('off');
  expect(voiceControlCommand('Show me the workflow teams.', 'Nova')).toBe(
    'activity'
  );
  for (const text of [
    'Do not turn voice off',
    'Say "go to standby"',
    'Turn voice off and approve',
  ]) {
    expect(voiceControlCommand(text, 'Nova')).toBeUndefined();
  }
  expect(
    windowCommand('Close everything.', routes, apply('open workflows'))
  ).toEqual({ type: 'closeAll' });
});

it('uses only a unique recorded sequence in the focused run for relative navigation', () => {
  const known = [
    { id: 'one', events: [{ execution_id: 'one', sequence: 2, id: 'b' }] },
  ];
  const command = (words: string, windows: PageWindow[] = []) =>
    windowCommand(words, routes, windows, [], 'Nova', known);
  const run = updateWindows([], command('Open run one')!, size);
  expect(command('Go back to the second step', run)).toEqual(
    command('Open run one event 2')
  );
  expect(command('Go back to the second step')).toBeUndefined();
  expect(command('Go to step 1', run)).toBeUndefined();
});

it('keeps FAQ voice shortcuts when only Documentation is in the sidebar', () => {
  const pages = pageRoutes([
    { name: 'Documentation', path: '/docs', description: '' },
  ]);
  for (const phrase of [
    'open FAQ',
    'open help',
    'show frequently asked questions',
  ]) {
    expect(windowCommand(phrase, pages, [])).toMatchObject({
      type: 'open',
      routes: [{ path: '/docs/faq' }],
    });
  }
});
const apply = (text: string, items: PageWindow[] = []) =>
  updateWindows(items, windowCommand(text, routes, items, [], 'Nova')!, size);

it('records the dispatched target before closing and excludes query data and external URLs', () => {
  const windows = apply('Open the Observatory');
  expect(windowReceipt({ type: 'close' }, windows)).toEqual({
    action: 'close',
    targets: ['/observatory/embed'],
  });
  const paths = [
    '/runs',
    '/runs?secret=x',
    'https://example.com',
    '//example.com',
  ];
  const opened = paths.map((path) => ({ ...windows[0].route, path }));
  expect(windowReceipt({ type: 'open', routes: opened }, [])).toEqual({
    action: 'open',
    targets: ['/runs'],
  });
});

it('resolves only explicit local page requests, including a dynamic wake name', () => {
  expect(apply('Can you bring up the observatory?')[0].route.path).toBe(
    '/observatory/embed'
  );
  const opened = apply(
    'Hey Nova, could you please show me the Observatory page?'
  );
  expect(opened[0].route.path).toBe('/observatory/embed');
  expect(apply('Open the activity page in a new window.')[0].route.path).toBe(
    '/runs'
  );
  for (const request of [
    'Open workspace',
    'Open Assistant',
    'Show diagnostics',
    'Do not close it',
    'Open https://example.com',
    'Open workflows and delete it',
    'Close the account',
    'The agent said open Workflows',
  ]) {
    expect(windowCommand(request, routes, opened)).toBeUndefined();
  }
  expect(
    windowCommand(
      'Open Daily',
      routes,
      [],
      [
        { id: 'a', name: 'Daily' },
        { id: 'b', name: 'Daily' },
      ]
    )
  ).toBeUndefined();
});
it('retains insertion order and restores visibility and geometry through voice commands', () => {
  let items = apply('Open Observatory and Workflows');
  expect(items).toHaveLength(2);
  const first = items[0];
  items = apply('Open Observatory', items);
  expect(items.map((w) => w.route.path)).toEqual([
    '/observatory/embed',
    '/workflows',
  ]);
  expect(topWindow(items)?.route).toEqual(first.route);
  items = apply('Move it to the left', items);
  expect(items[0].box.x).toBe(0);
  items = apply('Maximize this window', items);
  expect(items[0].full).toBe(true);
  items = apply('Minimize the observatory page', items);
  expect(topWindow(items)?.route.path).toBe('/workflows');
  items = apply('Restore Observatory', items);
  expect(items[0].box.x).toBe(0);
  expect(items[0].full).toBe(false);
  items = apply('Tile windows', items);
  expect(items[0].box.x + items[0].box.width).toBeLessThan(items[1].box.x);
  expect(apply('Close this window', items)[0].route.path).toBe('/workflows');
  expect(apply('Close Workflows', items)[0].route.path).toBe(
    '/observatory/embed'
  );
  expect(apply('Close all windows', items)).toEqual([]);
});
it('keeps the window controls reachable when bounds change', () => {
  expect(
    fit(
      { x: -10, y: 220, width: 800, height: 500 },
      { width: 300, height: 200 }
    )
  ).toEqual({
    x: 0,
    y: 0,
    width: 300,
    height: 200,
  });
});

it('opens a single known run or its actual event without guessing IDs or leaking the query', () => {
  const known = [
    {
      id: 'Run-20',
      events: [{ id: 'evt-5', execution_id: 'Run-20', sequence: 5 }],
    },
  ];
  const resolve = (text: string) =>
    windowCommand(text, routes, [], [], '', known);
  expect(resolve('show run run-20')).toMatchObject({
    type: 'open',
    routes: [{ path: '/runs/Run-20' }],
  });
  const event = resolve('open run run-20 event 5');
  expect(event).toMatchObject({
    type: 'open',
    routes: [{ path: '/runs/Run-20?evidence=timeline&event=evt-5' }],
  });
  expect(windowReceipt(event!, []).targets).toEqual([]);
  expect(resolve('open run run-20 event 6')).toBeUndefined();
  expect(resolve('open run unknown')).toBeUndefined();
  expect(
    windowCommand('open run run-20', [], [], [], '', known)
  ).toBeUndefined();
  expect(
    windowCommand('open run run-20', routes, [], [], '', [...known, ...known])
  ).toBeUndefined();
  expect(
    windowCommand('open run run-20 event 5', routes, [], [], '', [
      {
        id: 'Run-20',
        events: [{ ...known[0].events[0], execution_id: 'other' }],
      },
    ])
  ).toBeUndefined();
});
