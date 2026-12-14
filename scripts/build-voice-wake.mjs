import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The paired browser and the Next app use the same self-contained worker. No
// remote imports, model downloads or name lookups happen while listening.
const out = resolve(process.argv[2] || 'public/agency/wake');
const assets = 'node_modules/dsh-orb-kws';
await mkdir(out, { recursive: true });
await copyFile(fileURLToPath(import.meta.resolve('@sherpaw/kws/module.wasm')), out + '/kws.wasm');
for (const file of ['tokens.txt', 'en.phone', 'encoder', 'decoder', 'joiner']) {
  const source = file.includes('.')
    ? file
    : file + '-epoch-13-avg-2-chunk-8-left-64' + (file === 'decoder' ? '' : '.int8') + '.onnx';
  await copyFile(assets + '/kws/' + source, out + '/' + file);
}
const notice = await Promise.all(
  ['dsh-orb-kws/NOTICE.md', 'dsh-orb-kws/LICENSE', 'any-ascii/LICENSE', 'phonemize/LICENSE'].map(
    (path) => readFile('node_modules/' + path, 'utf8')
  )
);
await writeFile(out + '/NOTICE.txt', 'Sherpa-ONNX and @sherpaw/kws (Apache 2.0)\n' + notice.join('\n'));
await build({
  entryPoints: ['components/conversations/wake/worker.mjs'],
  outfile: out + '/agent-worker.js',
  bundle: true,
  format: 'esm',
  minify: true,
  external: ['node:module'],
  target: 'es2022',
  // Emscripten resolves the wasm relative to its own prebuilt/ module.
  plugins: [
    {
      name: 'colocate-wasm',
      setup(builder) {
        builder.onLoad({ filter: /wasm-[^/]+\.js$/ }, async ({ path }) => ({
          contents: (await readFile(path, 'utf8')).replaceAll('./prebuilt/kws.wasm', './kws.wasm'),
        }));
      },
    },
  ],
});
