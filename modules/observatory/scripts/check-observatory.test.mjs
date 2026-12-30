import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { duplicates, differences } from './check-observatory.mjs';

test('detects repeated implementation within or across files and ignores headers', () => {
  const source = Array.from(
    { length: 12 },
    (_, i) => 'const placement' + i + ' = checkFurniture(' + i + ');'
  ).join('\n');
  const imports = Array.from(
    { length: 12 },
    (_, i) => 'import {item' + i + "} from './source" + i + "';"
  ).join('\n');
  assert.deepEqual(
    duplicates([
      ['a', imports],
      ['b', imports],
    ]),
    []
  );
  assert.equal(
    duplicates([
      ['a', source],
      ['b', source.replaceAll('\n', '\n  // floor\n  ')],
    ]).length,
    1
  );
  assert.equal(duplicates([['a', source + '\n' + source]]).length, 1);
});

test('compares only named files and accepts platform line endings', (t) => {
  const roots = ['left', 'right'].map((name) =>
    mkdtempSync(join(tmpdir(), 'observatory-' + name))
  );
  const file = 'shared.ts';
  t.after(() => {
    for (const root of roots) {
      unlinkSync(join(root, file));
      rmdirSync(root);
    }
  });
  const [left, right] = roots;
  writeFileSync(join(left, file), 'export const size = 4;\n');
  writeFileSync(join(right, file), 'export const size = 4;\r\n');
  assert.deepEqual(differences(left, right, [file]), []);
  writeFileSync(join(right, file), 'export const size = 5;\n');
  assert.deepEqual(differences(left, right, [file]), [file]);
  assert.throws(() => differences(left, right, ['missing.ts']), {
    code: 'ENOENT',
  });
});
