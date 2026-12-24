import {
  isObservatorySeat,
  observatorySeatContact,
} from '../engine/rendering/agentBehaviorTargets';
import { moveOfficeAssembly, observatoryObjectGroup } from '../engine/world/officeAssemblies';
import { captureSetup, type AssetIndex } from '../engine/world/setupCapture';
import type {
  ObservatoryLayoutDocument,
  ObservatoryMap,
  ObservatoryRoom,
  ObservatoryObject,
} from '../engine/world/layoutTypes';
import { approaches, key, type aisles } from './furnishingRoutes';
import { observatoryObjectVisibleBounds } from '../engine/world/objectGeometry';
import { availableSpace } from './furnishingSpace';

export type RoomMove = { label: string; ids: string[] };
export type TryChange = (edit: ObservatoryLayoutDocument, changed: ObservatoryObject[]) => boolean;

function movableGroups(
  map: ObservatoryMap,
  room: ObservatoryRoom,
  assets: AssetIndex,
  tile: number
) {
  const seen = new Set<string>();
  const items = map.objects.filter((o) => o.roomId === room.id);
  const rugs = items
    .filter((o) => (o.render?.depth ?? 18) <= 2 && !o.runtime?.setupId)
    .map((o) => observatoryObjectVisibleBounds(o, assets.get(o.assetId), tile));
  const assigned = new Set([...map.agents, ...map.rooms].map((a) => a.runtime?.targetObjectId));
  const homes = new Set(map.agents.map((a) => key(a.position)));
  const groups: ObservatoryObject[][] = [];
  for (const root of items) {
    if (seen.has(root.id) || root.runtime?.targetObjectId) continue;
    const group = observatoryObjectGroup(map, root.id);
    const ids = new Set(group.map((o) => o.id));
    for (const id of ids) seen.add(id);
    // Moving the editor group as a unit preserves IDs, chair offsets and trim.
    // Protect homes, live assignments, plumbing and wall-mounted assemblies.
    if (
      group.some(
        (o) =>
          o.roomId !== room.id ||
          !assets.has(o.assetId) ||
          assigned.has(o.id) ||
          o.runtime?.workflowId ||
          o.runtime?.runId ||
          o.runtime?.assignedWorkflows?.length ||
          (o.runtime?.targetObjectId && !ids.has(o.runtime.targetObjectId)) ||
          o.render?.depth === 12 ||
          o.runtime?.role === 'wall' ||
          /pantry-(counter|hutch)|fridge|oven-front|kitchen-cabinet|kitchenette|sink|washstand|bathroom-fixture|appliance|stairs|open-door|water-cooler|server-rack|runtime-server/.test(
            (o.runtime?.role ?? '') + ' ' + o.assetId
          ) ||
          (isObservatorySeat(o) && homes.has(key(observatorySeatContact(o, assets, tile).point)))
      )
    )
      continue;
    if (!group.some((o) => o.blocksMovement || isObservatorySeat(o))) continue;
    // A separately placed rug visually anchors a seating island. Moving
    // just its table leaves chairs straddling the edge of the rug.
    if (
      group.some(
        (o) =>
          isObservatorySeat(o) || o.runtime?.role === 'sofa' || o.runtime?.role === 'workstation'
      )
    ) {
      const p = observatoryObjectVisibleBounds(root, assets.get(root.assetId), tile);
      if (
        rugs.some(
          (r) =>
            p.x + p.width / 2 >= r.x &&
            p.x + p.width / 2 <= r.x + r.width &&
            p.y + p.height / 2 >= r.y &&
            p.y + p.height / 2 <= r.y + r.height
        )
      )
        continue;
    }
    // Numbered scenery sprites are often the other half of an unlinked
    // exhibit. Only move those inside an explicit combination.
    if (root.runtime?.role === 'scenery' && !root.runtime.setupId && /\d{3}$/.test(root.assetId))
      continue;
    // A hand-edited surface can have an unlinked overlay. Leave it intact
    // when we cannot tell which desk owns the free-standing prop.
    const loose = items.filter(
      (o) =>
        !ids.has(o.id) &&
        !o.runtime?.targetObjectId &&
        !o.blocksMovement &&
        (o.render?.depth ?? 18) > 12 &&
        !isObservatorySeat(o)
    );
    if (
      loose.some((p) => group.some((o) => o.blocksMovement && key(o.position) === key(p.position)))
    )
      continue;
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
}

export function rearrange(
  layout: () => ObservatoryLayoutDocument,
  mapId: string,
  room: ObservatoryRoom,
  assets: AssetIndex,
  network: () => ReturnType<typeof aisles>,
  accept: TryChange,
  variant: number
) {
  const tile = layout().world.grid.tileSize;
  const floor = () => layout().world.maps.find((m) => m.id === mapId)!;
  const moves: RoomMove[] = [];
  const groups = movableGroups(floor(), room, assets, tile);
  let probes = 0;
  for (const group of groups) {
    if (probes >= 32) break;
    const map = floor();
    const ids = group.map((o) => o.id);
    const root = group.find(
      (o) => !o.runtime?.targetObjectId && (o.blocksMovement || isObservatorySeat(o))
    );
    if (!root) continue;
    const name = assets.get(root.assetId)!.label;
    const labels: Record<string, string> = {
      workstation: 'Workstation',
      'planning-surface': 'Meeting table',
      'break-table': 'Dining table',
      'visitor-desk': 'Visitor desk',
      'reading-table': 'Side table',
      sofa: 'Sofa',
      reference: 'Bookcase',
    };
    const label =
      labels[root.runtime?.role ?? ''] ??
      (/[_]|\d{3}$/.test(name) ? 'Room fixture' : name.replace(/^Modern Office /, ''));
    const setup = captureSetup(group, assets, {
      id: root.id,
      group: 'Existing',
      label,
      purpose: '',
      tileSize: tile,
    });
    const x = Math.min(...group.map((o) => o.position.x)),
      y = Math.min(...group.map((o) => o.position.y));
    const rest = { ...map, objects: map.objects.filter((o) => !ids.includes(o.id)) };
    const access = approaches(rest, room, assets, tile);
    const current = network();
    // A group's own old approach will follow it. Penalize crossing other
    // routes and compare to leaving the group exactly where it started.
    const paths = new Map(
      [...current.paths].filter(([id]) => !ids.some((v) => id === v || id.startsWith(v + '/')))
    );
    const spots = availableSpace(
      rest,
      room,
      assets,
      tile,
      access,
      { ...current, paths },
      true
    )(setup, variant);
    const stay = spots.find((s) => s.x === x && s.y === y);
    // Overlapping artwork can indicate a hand-assembled group with
    // no explicit links. Leave it in place rather than splitting it.
    if (!stay) continue;
    const paired = rest.objects.filter(
      (o) =>
        o.roomId === room.id &&
        ((group.some((v) => v.runtime?.role === 'tea-service') &&
          o.runtime?.role === 'refreshments') ||
          (/lamp/.test(root.assetId) && ['sofa', 'reference'].includes(o.runtime?.role ?? '')) ||
          (root.runtime?.role === 'reading-table' && o.runtime?.role === 'sofa'))
    );
    if (
      paired.some(
        (o) =>
          Math.abs(o.position.y - root.position.y) <= 1 &&
          (o.position.x + (o.size?.width ?? 1) === root.position.x ||
            root.position.x + (root.size?.width ?? 1) === o.position.x)
      )
    )
      continue;
    const choices = spots.filter((s) => {
      const distance = Math.abs(s.x - x) + Math.abs(s.y - y);
      return (
        distance > 0 &&
        s.score + 0.65 + distance * (root.runtime?.role === 'scenery' ? 0.55 : 0.15) < stay.score
      );
    });
    for (const spot of choices.slice(0, 3)) {
      if (probes++ >= 32) break;
      const dx = spot.x - x,
        dy = spot.y - y;
      const edit = moveOfficeAssembly(layout(), mapId, root.id, {
        x: root.position.x + dx,
        y: root.position.y + dy,
      });
      if (!edit.changed) continue;
      const changed = edit.layout.world.maps
        .find((m) => m.id === mapId)!
        .objects.filter((o) => ids.includes(o.id));
      if (changed.length !== ids.length || changed.some((o) => o.roomId !== room.id)) continue;
      if (!accept(edit.layout, changed)) continue;
      moves.push({ label, ids });
      break;
    }
  }
  return moves;
}
