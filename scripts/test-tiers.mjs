import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import ts from 'typescript';

const critical = [
  'lib/api/auth.test.ts',
  'components/main-agent-monitor/ApprovalCard.test.tsx',
  'proxy.test.ts',
];
const unit = /\.test\.tsx?$/;

function git(...args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 ** 2,
  });
}

function changes(base) {
  // Preserve removals, including the old side of a move. The new tree may have lost its consumers.
  const diff = (...args) =>
    git('diff', '--name-only', '--no-renames', '-z', ...args);
  let names =
    diff('--cached') +
    diff() +
    git('ls-files', '--others', '--exclude-standard', '-z');
  if (base) {
    const commit = git(
      'rev-parse',
      '--verify',
      '--end-of-options',
      base + '^{commit}'
    ).trim();
    names += diff(commit + '...HEAD');
  }
  return [...new Set(names.split('\0').filter(Boolean))].sort();
}

function sources() {
  return git(
    'ls-files',
    '-co',
    '--exclude-standard',
    '-z',
    '--',
    '*.ts',
    '*.tsx',
    '*.js',
    '*.jsx',
    '*.mjs'
  )
    .split('\0')
    .filter(Boolean);
}

function consumersOf(files) {
  const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  if (config.error) throw new Error('Cannot read tsconfig.json');
  const { options, errors } = ts.convertCompilerOptionsFromJson(
    config.config.compilerOptions,
    process.cwd()
  );
  if (errors.length) throw new Error('Invalid TypeScript settings');
  const cache = ts.createModuleResolutionCache(
    process.cwd(),
    (path) => path,
    options
  );
  const graph = new Map();
  for (const file of files) {
    const { importedFiles } = ts.preProcessFile(
      readFileSync(file, 'utf8'),
      true,
      true
    );
    for (const { fileName } of importedFiles) {
      if (!fileName.startsWith('.') && !fileName.startsWith('@/')) continue;
      const { resolvedModule } = ts.resolveModuleName(
        fileName,
        resolve(file),
        options,
        ts.sys,
        cache
      );
      if (!resolvedModule) continue;
      const dep = relative(process.cwd(), resolvedModule.resolvedFileName)
        .split(sep)
        .join('/');
      if (!graph.has(dep)) graph.set(dep, new Set());
      graph.get(dep).add(file);
    }
  }
  return graph;
}

function affected(files, nearest) {
  if (!files.length) return [];
  if (
    files.some(
      (path) =>
        !existsSync(path) ||
        !/^(app|components|hooks|lib|modules)\//.test(path) ||
        !/\.[jt]sx?$/.test(path) ||
        path.endsWith('.d.ts') ||
        /^app\/(layout|providers)\./.test(path)
    )
  )
    return null;
  if (nearest && files.every((path) => unit.test(path))) return files;

  const graph = consumersOf(sources());
  const selected = new Set();
  for (const file of files) {
    const seen = new Set();
    let layer = [file];
    while (layer.length) {
      layer.forEach((path) => seen.add(path));
      if (nearest && layer.some((path) => unit.test(path))) break;
      layer = [
        ...new Set(layer.flatMap((path) => [...(graph.get(path) ?? [])])),
      ].filter((path) => !seen.has(path));
    }
    const tests = [...seen].filter((path) => unit.test(path));
    // Every input needs an impact path, even if another input already found tests.
    if (!tests.length) return null;
    tests.forEach((path) => selected.add(path));
  }
  return [...selected];
}

function audit() {
  // A match suggests shared setup or a table of cases. It never suppresses a test.
  const groups = new Map();
  for (const file of sources().filter(
    (path) => unit.test(path) || path.endsWith('.spec.ts')
  )) {
    if (!existsSync(file)) continue;
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest
    );
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        /^(it|test)(\.|$)/.test(node.expression.getText(source))
      ) {
        const fn = node.arguments.find(
          (arg) => ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)
        );
        if (fn) {
          const tokens = [];
          function collect(child) {
            tokens.push(ts.isIdentifier(child) ? child.text : child.kind);
            ts.forEachChild(child, collect);
          }
          collect(fn);
          const key = JSON.stringify(tokens);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push({
            location:
              file +
              ':' +
              (source.getLineAndCharacterOfPosition(node.getStart(source))
                .line +
                1),
            body: fn.getText(source),
          });
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const exact = new Set(group.map((entry) => entry.body)).size === 1;
    console.log(
      exact ? 'same body' : 'similar structure',
      ...group.map((entry) => entry.location)
    );
  }
}

function plan(tier, base) {
  if (tier === 'nightly') return { mode: 'nightly' };
  if (tier === 'full') return { mode: 'full', reason: 'full regression' };
  try {
    const files = changes(base);
    const tests = affected(files, tier === 'dev');
    if (!tests)
      return { mode: 'full', reason: 'shared, removed or unmapped input' };
    const selected = [
      ...new Set(tier === 'commit' ? [...tests, ...critical] : tests),
    ].sort();
    return {
      mode: selected.length ? 'selected' : 'none',
      changes: files,
      tests: selected,
    };
  } catch (error) {
    return { mode: 'full', reason: 'cannot resolve impact: ' + error.message };
  }
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    base: { type: 'string' },
    list: { type: 'boolean' },
    live: { type: 'boolean' },
  },
});
const [tier] = positionals;
if (
  positionals.length !== 1 ||
  !['dev', 'commit', 'full', 'nightly', 'audit'].includes(tier)
) {
  throw new Error('Specify dev, commit, full, nightly or audit');
}
if (values.live && tier !== 'nightly')
  throw new Error('--live is only valid for nightly');
if (tier === 'audit') {
  audit();
} else {
  const result = plan(tier, values.base);
  console.log(JSON.stringify(result));
  if (!values.list && result.mode !== 'none') {
    const nightly = result.mode === 'nightly';
    if (
      values.live &&
      (!process.env.E2E_FRONTEND_URL || !process.env.E2E_BACKEND_URL)
    ) {
      throw new Error(
        'Set E2E_FRONTEND_URL and E2E_BACKEND_URL for an isolated test stack.'
      );
    }
    const cli = createRequire(import.meta.url).resolve(
      nightly ? '@playwright/test/cli' : 'vitest/vitest.mjs'
    );
    const args = nightly ? ['test'] : ['run', ...(result.tests ?? [])];
    // The default scheduled job only starts its own server for signed-out journeys.
    if (nightly && !values.live) {
      process.env.E2E_STANDALONE = '1';
      args.push('--grep', '@standalone', '--workers=1');
    }
    const child = spawnSync(process.execPath, [cli, ...args], {
      stdio: 'inherit',
    });
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
  }
}
