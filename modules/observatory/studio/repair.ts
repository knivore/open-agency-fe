import {
  completeOfficeDeskFront,
  moveOfficeAssembly,
  observatoryObjectGroup,
} from '../engine/world/officeAssemblies';
import {
  isObservatorySeat,
  objectCollisionGridRect,
  observatorySeatContact,
} from '../engine/rendering/agentBehaviorTargets';
import { observatoryObjectVisibleBounds as box } from '../engine/world/objectGeometry';
import { planDoorway, type DoorwayPlan } from '../engine/world/doorGuide';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import type { AssetIndex } from '../engine/world/setupCapture';
import { approaches, neighbours } from '../generation/furnishingRoutes';
import { doorLaneIssue } from '../engine/world/doorClearance';
import { rectInRoom } from '../engine/world/roomShape';
import { inspectBuilding, type Report, type Issue } from './inspect';

const fingerprint = (v: Issue) => [v.code, v.roomId, v.objectId, v.stopId, v.message].join('/');
// Compare identities, not just totals. Clearing one entrance cannot justify
// losing a different workstation or a landing on the neighbouring level.
export function regression(before: Report, after: Report) {
  for (const floor of before.floors) {
    const next = after.floors.find((f) => f.map.id === floor.map.id);
    if (!next) return 'Would remove ' + floor.map.name;
    const old = new Set(floor.issues.map(fingerprint));
    const issue = next.issues.find((i) => !old.has(fingerprint(i)));
    if (issue) return issue.message;
    const accessible = new Set(next.stops.filter((s) => s.back.length).map((s) => s.id));
    if (floor.stops.some((s) => s.back.length && !accessible.has(s.id)))
      return 'Would lose access to furniture.';
  }
}
export function repair(before: Report, index: number, issue: Issue, assets: AssetIndex) {
  const { layout, tile } = before;
  const floor = before.floors[index];
  if (!floor?.issues.includes(issue)) return;
  const map = layout.world.maps[index];
  const o = map.objects.find((v) => v.id === issue.objectId);
  const support = map.objects.find((v) => v.id === o?.runtime?.targetObjectId);
  const room = map.rooms.find((r) => r.id === o?.roomId);
  // A decoration can hide a doorway even when the floor remains walkable.
  const lanes = room ? approaches(map, room, assets, tile).lanes.filter((l) => !l.obstruction) : [];
  function check(candidate: typeof layout, door?: Pick<DoorwayPlan, 'entrance' | 'landing'>) {
    if (!validateObservatoryLayout(candidate).layout) return;
    const after = inspectBuilding(candidate, assets);
    const changed = candidate.world.maps[index];
    if (o && room && !issue.doorTarget) {
      const original = new Map(map.objects.map((p) => [p.id, p]));
      for (const p of changed.objects) {
        const old = original.get(p.id);
        if (!old || (old.position.x === p.position.x && old.position.y === p.position.y)) continue;
        if (
          p.roomId !== old.roomId ||
          lanes.some((lane) => doorLaneIssue(lane, [p], assets, tile)) ||
          !rectInRoom({ ...p.position, ...(p.size ?? { width: 1, height: 1 }) }, room)
        )
          return;
      }
    }
    if (
      after.floors[index].issues.some((i) => fingerprint(i) === fingerprint(issue)) ||
      regression(before, after)
    )
      return;
    return { layout: candidate, after, door };
  }
  const copy = structuredClone(layout);
  const dest = copy.world.maps[index];
  if (issue.doorTarget) {
    const plan = planDoorway(map, issue.doorTarget, assets, tile, true);
    if (!plan?.proposed) return;
    dest.rooms = structuredClone(plan.proposed.rooms);
    return check(copy, { entrance: plan.entrance, landing: plan.landing });
  }
  if (!o) return;
  const part = dest.objects.find((v) => v.id === o.id)!;
  if (issue.code === 'trim') {
    const finish = completeOfficeDeskFront(o, assets, tile);
    if (!finish || map.objects.some((c) => c.id === finish.id)) return;
    dest.objects.push(finish);
    return check(copy);
  }
  if (issue.code === 'support' && support) {
    const desk = box(support, assets.get(support.assetId), tile),
      screen = box(o, assets.get(o.assetId), tile);
    const origin = o.render?.offsetPx ?? { x: 0, y: 0 };
    const middle = screen.x + screen.width / 2;
    const dx =
      middle < desk.x || middle > desk.x + desk.width ? desk.x + desk.width / 2 - middle : 0;
    part.render = {
      ...part.render,
      offsetPx: {
        x: origin.x + Math.round(dx),
        y: origin.y + Math.round(desk.y + desk.height * 0.4 - screen.y - screen.height),
      },
    };
    return check(copy);
  }
  if (isObservatorySeat(o) && support) {
    const table = objectCollisionGridRect(support, assets);
    const p = observatorySeatContact(o, assets, tile).point;
    const tags = assets.get(o.assetId)?.tags;
    const above = tags?.includes('south-facing');
    if (!above && !tags?.includes('north-facing')) return;
    for (let i = 0; i < table.width; i++) {
      part.position = {
        x: o.position.x + table.x + i - p.x,
        y: o.position.y + table.y + (above ? -1 : table.height) - p.y,
      };
      const proposal = check(copy);
      if (proposal) return proposal;
    }
    return;
  }
  if (issue.code !== 'contact' && issue.code !== 'placement') return;
  if (
    observatoryObjectGroup(map, o.id).some(
      (v) => v.runtime?.role === 'workstation' || v.runtime?.workflowId
    )
  )
    return;
  const wall = o.runtime?.role === 'wall' || o.render?.depth === 12;
  if (wall && room && o.position.y === room.bounds.y && o.size?.height === 1 && !o.blocksMovement) {
    // A shallow wall sign can target the upper wall instead of the aisle.
    // Extend just the contact rectangle, keeping every painted pixel fixed.
    part.size = { ...o.size, height: 2 };
    const proposal = check(copy);
    if (proposal) return proposal;
  }
  const candidates =
    wall && room
      ? Array.from({ length: room.bounds.width }, (_, i) => i + 1)
          .flatMap((d) => [-d, d])
          .map((dx) => ({ ...o.position, x: o.position.x + dx }))
          .filter(
            (p) =>
              p.x >= room.bounds.x + 1 &&
              p.x + (o.size?.width ?? 1) <= room.bounds.x + room.bounds.width - 1
          )
      : neighbours(o.position);
  for (const point of candidates) {
    const edit = moveOfficeAssembly(copy, map.id, o.id, point);
    if (edit.changed) {
      if (wall) {
        const moved = edit.layout.world.maps[index].objects.find((p) => p.id === o.id)!;
        const a = box(moved, assets.get(o.assetId), tile);
        if (
          map.objects.some((p) => {
            if (p.id === o.id || p.roomId !== o.roomId || p.render?.depth !== o.render?.depth)
              return false;
            const b = box(p, assets.get(p.assetId), tile);
            return (
              a.x < b.x + b.width &&
              b.x < a.x + a.width &&
              a.y < b.y + b.height &&
              b.y < a.y + a.height
            );
          })
        )
          continue;
      }
      const proposal = check(edit.layout);
      if (proposal) return proposal;
    }
  }
}
