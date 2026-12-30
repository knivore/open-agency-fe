import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Only compare files whose contracts and implementation are meant to match.
// The sibling is optional so CI and open-source checkouts can run independently.
const shared = [
  'app/SelectionDrawer.tsx',
  'app/runtimeBehavior.ts',
  'app/runtimeFloors.ts',
  'app/useBuilderSession.ts',
  'builder/ArrangementControls.tsx',
  'builder/arrange.ts',
  'components/PlacementOverlay.tsx',
  'components/gameUpdateKey.ts',
  'engine/assets/moduleFullAssetRegistry.ts',
  'engine/selection.ts',
  'engine/rendering/cameraProjection.ts',
  'engine/world/grid.ts',
  'engine/world/layoutHistory.ts',
  'engine/world/placementGuide.ts',
  'generation/corridorGeneration.ts',
  'integrations/sseAdapter.ts',
  'integrations/streamConnection.ts',
  'integrations/webSocketAdapter.ts',
];

const read = (root, path) =>
  readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n');

function* sources(root, dir = '') {
  for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir ? dir + '/' + item.name : item.name;
    if (item.isDirectory()) {
      if (path !== 'assets' && path !== 'layouts') yield* sources(root, path);
    } else if (
      item.isFile() &&
      /\.tsx?$/.test(path) &&
      !/(?:\.(test|spec|generated)\.tsx?$|generatedAssetRegistry\.ts$)/.test(
        path
      )
    ) {
      yield [path, read(root, path)];
    }
  }
}

// Use the same floor as the original review. A copy must have ten meaningful
// lines and at least 250 characters, excluding imports, comments and punctuation.
export function duplicates(files) {
  const width = 10,
    seen = new Map(),
    issues = [];
  for (const [path, text] of files) {
    const rows = [];
    let inImport = false;
    for (const [index, raw] of text.split('\n').entries()) {
      const line = raw.trim().replace(/\s+/g, ' ');
      if (/^import\s/.test(line)) inImport = true;
      if (inImport) {
        inImport = !line.endsWith(';');
        continue;
      }
      if (
        !line ||
        /^(\/\/|\*|\/\*|export \{)/.test(line) ||
        /^[\s{}\[\](),;<>]*$/.test(line)
      )
        continue;
      rows.push({ line, number: index + 1 });
    }
    for (let i = 0; i + width <= rows.length; i++) {
      const key = rows
        .slice(i, i + width)
        .map((r) => r.line)
        .join('\n');
      const prior = seen.get(key);
      if (!prior) {
        seen.set(key, { path, rows, i });
        continue;
      }
      const distance = prior.path === path ? i - prior.i : Infinity;
      if (
        distance < width ||
        (i && prior.i && rows[i - 1].line === prior.rows[prior.i - 1].line)
      )
        continue;
      let end = i + width;
      while (
        end < rows.length &&
        end - i < distance &&
        rows[end].line === prior.rows[prior.i + end - i]?.line
      )
        end++;
      const block = rows
        .slice(i, end)
        .map((r) => r.line)
        .join('');
      if (block.length < 250) continue;
      issues.push(
        prior.path +
          ':' +
          prior.rows[prior.i].number +
          ' and ' +
          path +
          ':' +
          rows[i].number +
          ' (' +
          (end - i) +
          ' lines) ' +
          rows[i].line.slice(0, 60)
      );
    }
  }
  return issues;
}

export function differences(left, right, paths = shared) {
  return paths.filter((path) => read(left, path) !== read(right, path));
}
const script = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === script) {
  const root = dirname(dirname(script));
  const [option, other, ...extra] = process.argv.slice(2);
  if (option && (option !== '--compare' || !other || extra.length))
    throw Error(
      'Usage: node modules/observatory/scripts/check-observatory.mjs [--compare <other frontend root>]'
    );
  const issues = duplicates(sources(root));
  if (other) {
    const peer = resolve(other, 'modules', 'observatory');
    if (peer === root) throw Error('Select the other checkout.');
    issues.push(
      ...differences(root, peer).map((file) => 'Shared code differs in ' + file)
    );
  }
  for (const issue of issues) console.error(issue);
  if (issues.length) process.exitCode = 1;
  else
    console.log(
      'Observatory duplication check passed.' +
        (other ? ' Compared ' + shared.length + ' shared files.' : '')
    );
}
