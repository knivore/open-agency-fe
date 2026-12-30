import sharp from 'sharp';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewPage } from './report.mjs';
import { compare } from './compare.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const motion = process.argv.includes('--motion');
const output = join(
  root,
  motion ? 'tmp/observatory-motion' : 'tmp/observatory-visual'
);
const refs = join(here, motion ? 'motion-references' : 'references');
const args = process.argv.slice(2);
if (args.some((a) => a !== '--preview' && a !== '--motion'))
  throw Error('Use --motion for journeys and --preview to skip comparisons.');
const preview = args.includes('--preview');
await mkdir(output, { recursive: true });

// Intercept all requests in Playwright. Only files declared by the local bundle
// and public Observatory artwork can be loaded. No session or live server is used.
const images = new Map();
const bundle = await build({
  absWorkingDir: root,
  entryPoints: [join(here, motion ? 'motion.ts' : 'scene.ts')],
  bundle: true,
  write: false,
  globalName: 'review',
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  tsconfig: join(root, 'tsconfig.json'),
  plugins: [
    {
      name: 'local-sprites',
      setup(ctx) {
        ctx.onLoad({ filter: /\.(png|gif|webp|svg)$/i }, ({ path }) => {
          const url = '/sprite/' + images.size;
          images.set(url, path);
          return { loader: 'text', contents: url };
        });
      },
    },
  ],
});
const art = join(root, 'public/observatory-assets');
for (const name of await readdir(art))
  if (name.endsWith('.svg'))
    images.set('/observatory-assets/' + name, join(art, name));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const failures = [];
  const warnings = [];
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.stack);
  });
  await page.route('**/*', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><body></body>',
      });
    const file = images.get(path);
    if (!file) return route.abort();
    await route.fulfill({ path: file });
  });
  await page.goto('http://visual.invalid/');
  await page.addScriptTag({
    path: join(root, 'node_modules/phaser/dist/phaser.min.js'),
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const { names, officeVersion } = await page.evaluate(() => ({
    names: window.review.names,
    officeVersion: window.review.officeVersion,
  }));
  if (!Number.isSafeInteger(officeVersion) || officeVersion < 0)
    throw Error('Invalid published office version');
  if (!names.length || new Set(names).size !== names.length)
    throw Error('Invalid case list');
  const report = await page.evaluate(() => window.review.inspect());
  for (const item of [...report.reports, ...report.catalogue]) {
    for (const issue of item.issues) {
      const text = [
        item.name ?? item.id,
        issue.roomId,
        issue.objectId,
        issue.message,
      ]
        .filter(Boolean)
        .join(' / ');
      if (issue.severity === 'error' || issue.code === 'navigation')
        failures.push(text);
      else {
        warnings.push(text);
        console.warn(text);
      }
    }
    if (item.stairs) failures.push(...item.stairs);
  }
  const captures = [];
  const references = new Set(
    await readdir(refs).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return [];
    })
  );
  const seen = new Set();
  for (const name of names) {
    if (!/^[a-z0-9-]+$/.test(name)) throw Error('Invalid case ' + name);
    let sample;
    try {
      sample = await page.evaluate(
        (n) =>
          Promise.race([
            window.review.capture(n),
            new Promise((_, reject) =>
              setTimeout(() => reject(Error('Capture timed out: ' + n)), 90000)
            ),
          ]),
        name
      );
    } catch (error) {
      if (!motion) throw error;
      failures.push(name + ' ' + error.message);
      console.error(name, error.message);
      continue;
    }
    const { png, regions, hidden, rows, stages } = sample;
    for (const issue of hidden) failures.push(name + ' ' + issue);
    const bytes = Buffer.from(png.split(',')[1], 'base64');
    // Most presets share one sheet. Keep a version-specific override only
    // when a renderer change also affected a standalone preset (e.g. print).
    const versioned = name + '-v' + officeVersion + '.webp';
    const shared = name + '.webp';
    const file =
      name.startsWith('office-') ||
      name.startsWith('setups-') ||
      (motion && references.has(versioned))
        ? versioned
        : shared;
    if (motion && file !== shared && !name.startsWith('office-'))
      seen.add(shared);
    seen.add(file);
    await sharp(bytes)
      .webp({ lossless: true, effort: 2 })
      .toFile(join(output, file));
    const capture = { name, file, regions, hidden, rows, stages };
    captures.push(capture);
    if (preview) {
      console.log('Rendered', name);
      continue;
    }
    const expected = await readFile(join(refs, file)).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (!expected) {
      failures.push(name + ' needs a reference');
      continue;
    }
    const result = await compare(expected, bytes, regions);
    if (result.count) {
      failures.push(
        name +
          (result.resized
            ? ' resized'
            : ' changed ' +
              result.count +
              (result.count === 1 ? ' pixel in ' : ' pixels in ') +
              (result.rooms.join(', ') || 'shared space'))
      );
      capture.baseline = name + '-before.webp';
      await writeFile(join(output, capture.baseline), expected);
      if (result.diff) {
        capture.diff = name + '-diff.png';
        await writeFile(join(output, capture.diff), result.diff);
      }
    }
  }
  if (!preview)
    for (const file of references) {
      if (!file.endsWith('.webp') || seen.has(file)) continue;
      if (
        /-v\d+\.webp$/.test(file) &&
        !file.endsWith('-v' + officeVersion + '.webp')
      )
        continue;
      failures.push('Removed floor or sheet: ' + file);
    }
  const result = {
    ...report,
    captures,
    failures,
    errors,
    warnings,
    preview,
    motion,
  };
  await writeFile(join(output, 'review.json'), JSON.stringify(result, null, 2));
  await writeFile(join(output, 'index.html'), reviewPage(result));
  if (errors.length || failures.length)
    throw Error([...errors, ...failures].join('\n'));
  console.log(
    names.length,
    preview ? 'previews written' : 'visual references matched',
    output
  );
} finally {
  await browser.close();
}
