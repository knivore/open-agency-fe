// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

it('selects the nearest tests during edits and all consumers before a commit', () => {
  const root = mkdtempSync(join(tmpdir(), 'tier-fixture-'));
  // Never stage temporary files in a parent repository when invoked by a hook.
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) delete env[key];
  }
  const run = (cmd: string, ...args: string[]) =>
    execFileSync(cmd, args, { cwd: root, encoding: 'utf8', env });
  const plan = (tier = 'dev', ...options: string[]) =>
    JSON.parse(
      run(process.execPath, resolve('scripts/test-tiers.mjs'), tier, '--list', ...options)
    );
  const write = (path: string, text: string) => writeFileSync(join(root, path), text);
  const commit = () =>
    run(
      'git',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'user.name=Test',
      'commit',
      '--no-gpg-sign',
      '-qam',
      'sample'
    );
  try {
    run('git', 'init', '-q');
    mkdirSync(join(root, 'lib'));
    write(
      'tsconfig.json',
      '{"compilerOptions":{"paths":{"@/*":["./*"]},"moduleResolution":"bundler"}}'
    );
    write('lib/price.ts', 'export const amount = 3');
    write('lib/barrel.ts', "export { amount } from './price'");
    write('lib/view.test.tsx', "import { amount } from '@/lib/barrel'");
    write('lib/other.test.ts', '');
    run('git', 'add', '.');
    commit();
    expect(plan().mode).toBe('none');
    write('lib/price.ts', 'export const amount = 4');
    expect(plan().tests).toEqual(['lib/view.test.tsx']);
    commit();
    expect(plan('dev', '--base', 'HEAD~').tests).toEqual(['lib/view.test.tsx']);
    write('lib/price.ts', 'export const amount = 5');
    run('git', 'add', 'lib/price.ts');
    write('lib/new.test.ts', "import { amount } from './price'");
    expect(plan().tests).toEqual(['lib/new.test.ts']);
    const { tests } = plan('commit');
    expect(tests).toEqual(
      expect.arrayContaining(['lib/view.test.tsx', 'lib/new.test.ts', 'lib/api/auth.test.ts'])
    );
    expect(tests).not.toContain('lib/other.test.ts');
    expect(plan('dev', '--base', 'absent-ref').mode).toBe('full');
    expect(plan('full').mode).toBe('full');
    write('lib/unknown.ts', 'export const name = "new"');
    expect(plan().mode).toBe('full');
    rmSync(join(root, 'lib/unknown.ts'));
    renameSync(join(root, 'lib/price.ts'), join(root, 'lib/renamed.ts'));
    expect(plan().mode).toBe('full');
    // An unstaged removal stays in the index but has no body left to audit.
    rmSync(join(root, 'lib/other.test.ts'));
    write('lib/a.test.ts', "it('one', () => expect(total()).toBe(1))");
    write('lib/b.test.ts', "it('two', () => expect(total()).toBe(2))");
    const audit = run(process.execPath, resolve('scripts/test-tiers.mjs'), 'audit');
    expect(audit).toContain('lib/a.test.ts');
    expect(audit).toContain('lib/b.test.ts');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30000);
