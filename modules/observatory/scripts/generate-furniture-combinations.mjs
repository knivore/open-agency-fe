import { access, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../assets/furnitures/', import.meta.url);
const read = async (path) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8'));
const [sources, { world }, manifest, rules] = await Promise.all([
  read('combination-sources.json'),
  read('../../layouts/publishedLayout.json'),
  read('furniture-manifest.generated.json'),
  read('furniture-interactions.json'),
]);
const roles = new Map(manifest.assets.map((a) => [a.id, a.semanticRole]));
const ids = new Set();
const decor = new Map();

// Export the seated actor's direction for consumers without the office
// pathfinder. "Front" and "back" filenames differ between chair sets.
function seatFacing(seat, parent) {
  if (!seat.runtime?.role?.endsWith('-seat')) return;
  if (!parent) throw Error('Seat without a surface ' + seat.id);
  const dx = seat.position.x - parent.position.x;
  const dy = seat.position.y - parent.position.y;
  if (dx < 0) return 'right';
  if (dx >= (parent.size?.width ?? 1)) return 'left';
  return dy < 0 ? 'down' : 'up';
}

// Never use the screenshot or the untrimmed sprite canvas as a placement
// reference. Capture the complete linked graph and its original paint order.
const combinations = sources.map(
  ({ id, label, group, purpose, level, roots, objects: standalone }) => {
    const map = world.maps.find((m) => m.id === 'map:level-' + level);
    if (!map || ids.has(id))
      throw Error('Unknown source level or duplicate combination ' + id);
    ids.add(id);
    // A builder preset can outlive its placement in the bundled office. Keep its
    // linked pieces together instead of mixing them with newer furniture by ID.
    const inventory = standalone ?? map.objects;
    const prefix = 'object:level-' + level + '-';
    const anchors = new Set(roots.map((name) => prefix + name));
    const selected = new Set(anchors);
    // Set iteration also visits inserted descendants, including trim on linked parts.
    for (const key of selected) {
      const part = inventory.find((o) => o.id === key);
      if (!part || (anchors.has(key) && part.runtime?.targetObjectId))
        throw Error('Missing or dependent root ' + key);
      for (const child of inventory)
        if (child.runtime?.targetObjectId === key) selected.add(child.id);
    }
    const objects = inventory.filter((o) => selected.has(o.id));
    if (new Set(objects.map((o) => o.roomId)).size !== 1)
      throw Error('Setup spans rooms ' + id);
    const x = Math.min(...objects.map((o) => o.position.x)),
      y = Math.min(...objects.map((o) => o.position.y));
    const width = Math.max(
      ...objects.map((o) => o.position.x - x + (o.size?.width ?? 1))
    );
    const height = Math.max(
      ...objects.map((o) => o.position.y - y + (o.size?.height ?? 1))
    );
    const localId = (key) => 'part:' + objects.findIndex((o) => o.id === key);
    const parts = objects.map((o) => {
      // SVG furnishings live outside the raster inventory. Keep their
      // locations in the export so a separate renderer can load both kinds.
      if (!roles.has(o.assetId)) {
        if (!/^decor:[a-z0-9-]+$/.test(o.assetId))
          throw Error('Unknown furniture ' + o.assetId);
        decor.set(
          o.assetId,
          '/observatory-assets/' + o.assetId.slice(6) + '.svg'
        );
      }
      const { role, targetObjectId } = o.runtime ?? {};
      const actionIds =
        rules.roles[role] ??
        rules.assets[o.assetId] ??
        rules.semanticRoles[roles.get(o.assetId)] ??
        [];
      return {
        id: localId(o.id),
        assetId: o.assetId,
        seatFacing: seatFacing(
          o,
          objects.find((part) => part.id === targetObjectId)
        ),
        position: { x: o.position.x - x, y: o.position.y - y },
        size: o.size,
        blocksMovement: o.blocksMovement,
        render: o.render,
        runtime:
          role || targetObjectId
            ? {
                role,
                targetObjectId: targetObjectId
                  ? localId(targetObjectId)
                  : undefined,
              }
            : undefined,
        actionIds,
      };
    });
    return { id, label, group, purpose, width, height, parts };
  }
);

for (const uri of decor.values()) {
  await access(new URL('../../../../public' + uri, root));
}
const output = new URL('furniture-combinations.generated.json', root);
const json =
  JSON.stringify(
    {
      schemaVersion: 1,
      tileSize: world.grid.tileSize,
      decor: Object.fromEntries(decor),
      combinations,
    },
    null,
    2
  ) + '\n';
if (process.argv.includes('--check')) {
  if ((await readFile(output, 'utf8')).replaceAll('\r\n', '\n') !== json)
    throw Error(
      'Combination geometry or interactions changed. Run node modules/observatory/scripts/generate-furniture-combinations.mjs'
    );
} else await writeFile(output, json);
console.log(combinations.length + ' furniture combinations');
