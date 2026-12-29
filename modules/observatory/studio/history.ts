import type {
  ObservatoryLayoutDocument as Layout,
  ObservatoryMap as Floor,
} from '../engine/world/layoutTypes';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { loadSetups, type AssetIndex } from '../engine/world/setupCapture';
import type { Template } from './rooms';

export type Version = { id: string; name: string; at: number; layout: Layout };
const levels = (layout: Layout) => [...layout.world.maps, ...(layout.world.reserveFloors ?? [])];
function snapshot(source: Layout) {
  const layout = structuredClone(source);
  delete layout.metadata;
  for (const m of levels(layout)) {
    delete m.stairs;
    delete m.visitorAssetIds;
    for (const a of m.agents) a.status = 'idle';
    for (const { runtime: r } of [...m.rooms, ...m.objects, ...m.agents]) {
      if (!r) continue;
      delete r.logs;
      delete r.recentEvents;
      delete r.runId;
      delete r.behavior;
    }
  }
  return layout;
}
export function checkpoint(layout: Layout, name: string): Version {
  if (!name.trim()) throw Error('Name this checkpoint.');
  return { name: name.trim(), at: Date.now(), id: crypto.randomUUID(), layout: snapshot(layout) };
}
export function restore(current: Layout, v: Version, assets: AssetIndex) {
  const checked = validateObservatoryLayout(v.layout);
  if (!checked.layout || checked.layout.world.id !== current.world.id)
    throw Error('Invalid checkpoint for this building.');
  const next = snapshot(checked.layout);
  for (const m of levels(next)) {
    const ids = [
      m.defaultFloorAssetId,
      ...m.rooms.flatMap((r) => [
        r.wallAssetId,
        r.floorAssetId,
        ...[...(r.floorAssetOverrides ?? []), ...(r.wallAssetOverrides ?? [])].map(
          (o) => o.assetId
        ),
      ]),
      ...m.objects.map((o) => o.assetId),
      ...m.agents.map((a) => a.assetId),
    ];
    const missing = ids.find((id) => id && !assets.has(id));
    if (missing) throw Error('Missing asset ' + missing);
  }
  // The server revision always belongs to the current draft. A restore must
  // never recover a publication marker or bypass its optimistic version check.
  next.metadata = { ...current.metadata, status: 'draft' };
  return next;
}
function diff<T extends { id: string }>(left: T[], right: T[]) {
  const a = new Map(left.map((o) => [o.id, JSON.stringify(o)])),
    b = new Map(right.map((o) => [o.id, JSON.stringify(o)]));
  return {
    added: right.filter((o) => !a.has(o.id)).length,
    removed: left.filter((o) => !b.has(o.id)).length,
    changed: right.filter((o) => a.has(o.id) && a.get(o.id) !== b.get(o.id)).length,
  };
}
function shell(f?: Floor) {
  if (!f) return;
  return { ...f, objects: undefined };
}
export function changes(left: Layout, right: Layout) {
  const a = levels(snapshot(left)),
    b = levels(snapshot(right));
  return [...new Set([...a, ...b].map((m) => m.id))].map((id) => {
    const from = a.find((m) => m.id === id),
      to = b.find((m) => m.id === id);
    const level = (l: Layout) => l.world.maps.findIndex((m) => m.id === id);
    return {
      id,
      from,
      to,
      architecture:
        level(left) !== level(right) || JSON.stringify(shell(from)) !== JSON.stringify(shell(to)),
      ...diff(from?.objects ?? [], to?.objects ?? []),
    };
  });
}

export type Shelf = { rooms: Template[]; versions: Version[]; revision: string };
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export const emptyShelf = (): Shelf => ({ rooms: [], versions: [], revision: '' });
export function readShelf(store: Store, key: string, assets: AssetIndex): Shelf {
  const raw = store.getItem(key);
  if (raw === null) return emptyShelf();
  const data: Shelf = JSON.parse(raw);
  if (!data.revision || !Array.isArray(data.rooms) || !Array.isArray(data.versions))
    throw Error('Invalid studio storage.');
  for (const entry of data.rooms) {
    const [setup] = loadSetups(JSON.stringify([entry.setup]), assets);
    if (
      !setup ||
      typeof entry.collection !== 'string' ||
      !Number.isInteger(entry.margin.x) ||
      !Number.isInteger(entry.margin.y) ||
      entry.groups.length !== setup.parts.length ||
      !entry.groups.every(Number.isInteger)
    )
      throw Error('Invalid room template.');
    entry.setup = setup;
  }
  for (const v of data.versions)
    if (
      !v.id ||
      typeof v.name !== 'string' ||
      !Number.isFinite(v.at) ||
      !validateObservatoryLayout(v.layout).layout
    )
      throw Error('Invalid checkpoint.');
  return data;
}
export function saveShelf(store: Store, key: string, current: Shelf, next: Shelf) {
  const raw = store.getItem(key);
  if ((raw === null ? '' : JSON.parse(raw).revision) !== current.revision)
    throw Error('Saved designs changed in another tab. Reopen the studio.');
  if (next.versions.length > 12 || next.rooms.length > 48)
    throw Error('Remove an entry first. Keep up to 12 checkpoints and 48 rooms.');
  const updated = { ...next, revision: crypto.randomUUID() };
  store.setItem(key, JSON.stringify(updated));
  return updated;
}
