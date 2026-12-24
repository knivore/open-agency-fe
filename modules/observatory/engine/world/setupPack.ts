import { zipSync, strToU8 } from 'fflate';
import catalog from '../../assets/furnitures/furniture-interactions.json';
import type { AssetIndex } from './setupCapture';
import type { FurnitureSetup } from './furnitureCombinations';

export async function buildSetupPack(
  setups: FurnitureSetup[],
  assets: AssetIndex,
  read = async (url: string) => {
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/'))
      throw Error('Could not load setup artwork.');
    return new Uint8Array(await response.arrayBuffer());
  }
) {
  if (!setups.length) throw Error('Choose at least one setup.');
  const files: Record<string, Uint8Array> = {};
  const index = [];
  const ids = new Set(setups.flatMap((s) => s.parts.map((o) => o.assetId)));
  // Resolve only through this installation's registry. Numeric filenames prevent
  // user labels and asset IDs from being interpreted as archive paths.
  const art = new Map<string, string>();
  for (const id of ids) {
    const asset = assets.get(id);
    if (!asset) throw Error('Unavailable artwork for ' + id);
    const { uri, ...source } = asset.source;
    let path = art.get(uri);
    if (!path) {
      const ext =
        uri.split(/[?#]/)[0].match(/\.(png|webp|gif|svg|jpe?g)$/i)?.[1] ??
        uri.match(/^data:image\/(png|webp|gif|jpeg|svg)/)?.[1];
      if (!ext) throw Error('Unsupported artwork for ' + asset.label);
      path = 'art/' + art.size + '.' + ext;
      files[path] = await read(uri);
      art.set(uri, path);
    }
    index.push({
      id,
      label: asset.label,
      source: { ...source, path },
      width: asset.width,
      height: asset.height,
      anchor: asset.anchor,
      collision: asset.collision,
      frame: asset.frame,
      animation: asset.animation,
      animations: asset.animations,
    });
  }
  const used = new Set(setups.flatMap((s) => s.parts.flatMap((p) => p.actionIds)));
  const actions = Object.fromEntries(
    Object.entries(catalog.actions).filter(([id]) => used.has(id))
  );
  if (Object.keys(actions).length !== used.size)
    throw Error('Unknown action. Refresh the library and retry.');
  files['furniture.json'] = strToU8(
    JSON.stringify({ schemaVersion: 1, assets: index, actions, setups }, null, 2)
  );
  files['README.txt'] = strToU8(
    [
      'Observatory furniture pack v1',
      'Keep furniture.json beside art/. Load each source.path relative to the manifest.',
      'Each setup has its own tileSize. Add part.position to the grid origin, multiply by tileSize, then apply render.offsetPx.',
      'Scale the full texture to render.sizePx. Keep sourceCrop in original texture pixels, including its scaled origin. Draw in depth order.',
      'Parts reference assets by assetId and actions by actionIds. Remap local IDs, runtime.targetObjectId and the group when copying.',
      'Keep solid footprints clear. Reserve chairs, shared props and front approaches before acting. Use seatFacing and seatInsetPx for chairs.',
      'This export includes only the selected furnishings. It contains no character sheets, application logic or runtime data.',
      'Original rights and license restrictions still apply to each asset. Check them before sharing.',
    ].join('\n')
  );
  return zipSync(files, { level: 0 });
}

export async function downloadSetupPack(setups: FurnitureSetup[], assets: AssetIndex) {
  const bytes = await buildSetupPack(setups, assets);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
  link.download = 'observatory-furniture-' + setups.length + '.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
