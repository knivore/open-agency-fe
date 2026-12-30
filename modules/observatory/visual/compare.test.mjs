import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewPage } from './report.mjs';
import sharp from 'sharp';
import { invisible } from './visibility.mjs';
import { compare } from './compare.mjs';

const png = (data, width = 2) =>
  sharp(Buffer.from(data), { raw: { width, height: 2, channels: 3 } })
    .png()
    .toBuffer();
test('one changed pixel identifies the affected room, even beside an unchanged room', async () => {
  const rooms = [
    { name: 'Kitchen', x: 0, y: 0, width: 1, height: 2 },
    { name: 'Lab', x: 1, y: 0, width: 1, height: 2 },
  ];
  const black = await png(Array(12).fill(0));
  const altered = await png([...Array(9).fill(0), 255, 0, 0]);
  assert.equal((await compare(black, black, rooms)).count, 0);
  const result = await compare(black, altered, rooms);
  assert.equal(result.count, 1);
  assert.deepEqual(result.rooms, ['Lab']);
  assert.ok(result.diff);
  assert.ok((await compare(black, await png(Array(6).fill(0), 1), rooms)).resized);
});
test('a visible chair cannot substitute for an invisible occupant at a second seat', () => {
  const regions = [
    { id: 'A', x: -1, y: 0, width: 2, height: 1 },
    { id: 'B', x: 1, y: 0, width: 1, height: 1 },
  ];
  const before = new Uint32Array([0, 0, 0, 0]);
  const after = new Uint32Array([1, 0, 0, 1]);
  assert.deepEqual(invisible(before, after, 2, regions), ['B']);
});
test('review links occupied, reference and diff images, escaping room data', () => {
  const capture = {
    name: 'office-1',
    file: 'office-1-v14.webp',
    diff: 'office-1-diff.png',
    baseline: 'office-1-before.webp',
  };
  const html = reviewPage({
    reports: [
      {
        name: 'office-1',
        label: 'Office',
        seats: 2,
        workstations: 1,
        reachable: 1,
        rooms: [{ name: '<Lab>', open: 12, filled: 4 }],
        issues: [],
      },
    ],
    captures: [capture, { name: 'office-1-occupied', file: 'office-1-occupied-v14.webp' }],
    catalogue: [],
    failures: ['changed pixels in <Lab>'],
    errors: [],
    warnings: [],
  });
  assert.match(html, /&lt;Lab&gt;/);
  assert.doesNotMatch(html, /<Lab>/);
  for (const file of [capture.file, capture.diff, capture.baseline, 'office-1-occupied-v14.webp'])
    assert.ok(html.includes(file));
});
test('motion review pairs the same stop with the reference and changed frames', () => {
  const c = {
    name: 'office-1',
    file: 'now.webp',
    baseline: 'before.webp',
    diff: 'delta.png',
    rows: [{ label: '<Desk>' }, { label: 'Coffee' }],
    stages: ['Approach', 'Contact', 'Settle', 'Action', 'Hold', 'Release'],
  };
  const html = reviewPage({
    reports: [],
    captures: [c],
    catalogue: [],
    failures: ['changed'],
    warnings: [],
    errors: [],
    motion: true,
  });
  for (const label of [
    '&lt;Desk&gt;',
    'Coffee',
    'Contact',
    'Release',
    'before.webp',
    'now.webp',
    'delta.png',
    '12 frames',
  ])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /<Desk>/);
});
test('workday report distinguishes planned visits, rendered waits and returns', () => {
  const html = reviewPage({
    reports: [],
    captures: [
      {
        name: 'office-1',
        file: 'office.webp',
        stages: ['Home'],
        rows: [{ label: 'Shift' }],
        metrics: {
          peak: { walking: 3, returned: 24, ticks: 12 },
          mode: '<Coffee>',
          shift: {
            returned: 30,
            people: 30,
            entries: 540,
            visits: 210,
            rooms: [{ name: '<Pantry>', visits: 20 }],
            advice: ['<Review>'],
            width: 2,
            height: 2,
            movement: [['1,0', 2]],
          },
          waitPulses: 2,
          detours: 1,
          steps: 30,
          elapsedMs: 104.3,
          pressure: [
            {
              requested: 24,
              placed: 24,
              movers: 18,
              peak: 6,
              home: 24,
              overflow: 5,
              medianMs: 1.236,
              maxMs: 4.567,
              totalMs: 45,
            },
          ],
        },
      },
    ],
    catalogue: [],
    failures: [],
    warnings: [],
    errors: [],
    motion: true,
    workday: true,
  });
  for (const label of [
    'Observatory workday',
    '&lt;Coffee&gt;',
    '24/24',
    '1.24',
    '540 tile entries',
    '30/30 returned',
    '&lt;Pantry&gt;',
    '&lt;Review&gt;',
    '4.57',
    '2 wait',
    '1 detour',
    '30 step',
    '24 returned in 12 ticks',
  ])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /<Coffee>/);
});
