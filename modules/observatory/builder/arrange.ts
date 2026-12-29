import { observatoryRoomInteriorBounds } from '../engine/rendering/agentBehaviorTargets';
import type {
  ObservatoryGridPoint as Point,
  ObservatoryGridRect as Rect,
} from '../engine/world/grid';
import type {
  ObservatoryLayoutDocument as Layout,
  ObservatoryMap as Floor,
  ObservatoryObject as Part,
} from '../engine/world/layoutTypes';
import type { AssetIndex } from '../engine/world/setupCapture';
import {
  cloneObservatoryLayout,
  type ObservatoryLayoutEditResult,
} from '../engine/world/layoutEditing';
import { observatoryObjectGroup, placeOfficeAssembly } from '../engine/world/officeAssemblies';
import { placementCheck, placementGuide } from '../engine/world/placementGuide';
import {
  placementParts,
  type ObservatoryPlacementRequest as Request,
} from '../engine/world/placementPreview';
import { pointInRoom } from '../engine/world/roomShape';

type Axis = 'x' | 'y';
export type ArrangeAction = 'alignX' | 'alignY' | 'spaceX' | 'spaceY';
export type Gap = { axis: Axis; gap: number; at: Point };
export type Plan = {
  objects: Part[];
  boxes: Rect[];
  gaps: Gap[];
  path: Point[];
  blocked: Point[];
  valid: boolean;
  issue: string | null;
  hint: string;
  aligned: boolean;
  move: boolean;
};
// Palette callers can return only a collision result without measurement guides.
export type CanvasPreview = Pick<Plan, 'objects' | 'valid'> & Partial<Plan>;
const length = (r: Rect, a: Axis) => (a === 'x' ? r.width : r.height);
const end = (r: Rect, a: Axis) => r[a] + length(r, a);
const cross = (a: Axis) => (a === 'x' ? 'y' : 'x');
const axes = ['x', 'y'] as const;
const shift = (p: Point, d: Point) => ({ x: p.x + d.x, y: p.y + d.y });
const translate = (parts: Part[], d: Point) =>
  parts.map((o) => ({ ...o, position: shift(o.position, d) }));
export function bounds(parts: Part[]): Rect {
  const x = Math.min(...parts.map((o) => o.position.x)),
    y = Math.min(...parts.map((o) => o.position.y));
  return {
    x,
    y,
    width: Math.max(...parts.map((o) => o.position.x + (o.size?.width ?? 1))) - x,
    height: Math.max(...parts.map((o) => o.position.y + (o.size?.height ?? 1))) - y,
  };
}

function groups(map: Floor, ids: string[], whole: boolean) {
  const seen = new Set<string>();
  return ids.flatMap((id) => {
    if (seen.has(id)) return [];
    const parts = observatoryObjectGroup(map, id, whole);
    if (!parts.length) return [];
    parts.forEach((p) => seen.add(p.id));
    return [{ parts, box: bounds(parts) }];
  });
}

function gapBetween(a: Rect, b: Rect, axis: Axis): Gap {
  const other = cross(axis);
  const gap = b[axis] - end(a, axis);
  const middle = end(a, axis) + gap / 2;
  const across = (Math.max(a[other], b[other]) + Math.min(end(a, other), end(b, other))) / 2;
  return { axis, gap, at: axis === 'x' ? { x: middle, y: across } : { y: middle, x: across } };
}

export function measure(boxes: Rect[], axis?: Axis): Gap[] {
  if (boxes.length < 2) return [];
  const span = (a: Axis) =>
    Math.max(...boxes.map((b) => b[a])) - Math.min(...boxes.map((b) => b[a]));
  const direction = axis ?? (span('x') >= span('y') ? 'x' : 'y');
  const sorted = [...boxes].sort((a, b) => a[direction] - b[direction]);
  return sorted
    .slice(1)
    .map((b, i) => gapBetween(sorted[i], b, direction))
    .filter((g) => g.gap >= 0);
}

// Match at most one tile in each direction. A close furniture edge takes
// precedence over a wall, but an already aligned axis always stays put.
function nearby(map: Floor) {
  const furniture = groups(
    map,
    map.objects.map((o) => o.id),
    true
  ).map((g) => g.box);
  return (box: Rect) => {
    const room = map.rooms.find((r) => pointInRoom(box, r));
    const neighbours = furniture.filter((b) => room && pointInRoom(b, room));
    const delta = { x: 0, y: 0 };
    const gaps: Gap[] = [];
    for (const axis of axes) {
      const other = cross(axis);
      const candidates = neighbours.filter(
        (b) => Math.max(b[other] - end(box, other), box[other] - end(b, other)) <= 4
      );
      const offsets = candidates.flatMap((b) => [
        b[axis] - box[axis],
        end(b, axis) - end(box, axis),
      ]);
      if (room) {
        const wall = observatoryRoomInteriorBounds(room);
        const [low, high] = axis === 'x' ? [wall.minX, wall.maxX] : [wall.minY, wall.maxY];
        offsets.push(low - box[axis], high + 1 - end(box, axis));
      }
      delta[axis] = offsets.includes(0) ? 0 : (offsets.find((v) => Math.abs(v) === 1) ?? 0);
      const facing = neighbours.filter(
        (b) => b[other] < end(box, other) && end(b, other) > box[other]
      );
      for (const sign of [-1, 1]) {
        const options = facing
          .map((b) => (sign < 0 ? gapBetween(b, box, axis) : gapBetween(box, b, axis)))
          .filter((g) => g.gap >= 0 && g.gap <= 5)
          .sort((a, b) => a.gap - b.gap);
        if (options.length) gaps.push(options[0]);
      }
    }
    return { delta, gaps };
  };
}

type Check = ReturnType<typeof placementCheck>;
function proposal(check: Check, sets: Part[][], move: boolean, issue?: string, axis?: Axis): Plan {
  const objects = sets.flat(),
    boxes = sets.map(bounds);
  const tested =
    issue || !objects.length
      ? { issue: issue ?? 'Choose furniture first.', blocked: [], path: [] }
      : check(objects, objects[0].position);
  return {
    objects,
    boxes,
    move,
    aligned: false,
    gaps: measure(boxes, axis),
    valid: !tested.issue,
    issue: tested.issue,
    blocked: tested.blocked,
    path: tested.path,
    hint:
      tested.issue ?? (sets.length === 1 ? 'Aisle clear' : sets.length + ' setups · Aisle clear'),
  };
}

// Local IDs repeat in the catalogue. Give each instance its own namespace
// before the existing placement transaction assigns permanent floor IDs.
function instance(parts: Part[], index: number) {
  const ids = new Map(parts.map((p) => [p.id, 'row:' + index + ':' + p.id]));
  return parts.map((o) => {
    const target = o.runtime?.targetObjectId;
    return {
      ...o,
      id: ids.get(o.id)!,
      runtime: {
        ...o.runtime,
        setupId: 'row:' + index,
        ...(target ? { targetObjectId: ids.get(target) ?? target } : {}),
      },
    };
  });
}

export function arrangementGuide(map: Floor, assets: AssetIndex, tile: number) {
  const check = placementCheck(map, assets, tile);
  const single = placementGuide(map, assets, tile, check);
  const near = nearby(map);
  return (
    request: Request,
    point: Point,
    options: { from?: Point; gap?: number; snap?: boolean } = {}
  ): Plan | null => {
    const { from, snap = false, gap = 1 } = options;
    if (!from) {
      const base = single(request, { x: point.x, y: point.y });
      if (!base) return null;
      const box = bounds(base.objects);
      const { delta } = near(box);
      // Don't magnetise an accessory away from its supporting table or silently
      // move a blocked drop off a protected tile.
      const candidate =
        snap &&
        base.valid &&
        !base.aligned &&
        !(request.kind === 'asset' && base.objects[0].runtime?.targetObjectId) &&
        (delta.x || delta.y)
          ? single(request, shift(point, delta))
          : null;
      const selected =
        candidate?.valid &&
        !candidate.aligned &&
        candidate.objects[0].roomId === base.objects[0].roomId
          ? candidate
          : base;
      const actual = bounds(selected.objects);
      return {
        ...selected,
        move: false,
        boxes: [actual],
        gaps: near(actual).gaps,
        aligned: selected !== base || base.aligned,
        hint:
          selected !== base
            ? 'Aligned to (' + selected.point.x + ', ' + selected.point.y + ')'
            : base.hint,
      };
    }
    const room = map.rooms.find((r) => pointInRoom(from, r));
    const axis = Math.abs(point.x - from.x) >= Math.abs(point.y - from.y) ? 'x' : 'y';
    const distance = point[axis] - from[axis];
    const first = placementParts(request, { x: from.x, y: from.y }, map, assets, tile);
    if (!first.length) return null;
    const stride = length(bounds(first), axis) + gap;
    const count = 1 + Math.floor(Math.abs(distance) / stride);
    if (
      !room ||
      !pointInRoom(point, room) ||
      !Number.isSafeInteger(count) ||
      count < 1 ||
      count > map.size[axis === 'x' ? 'width' : 'height']
    )
      return proposal(check, [], false, 'Keep the row inside one room.');
    const sets = Array.from({ length: count }, (_, i) => {
      const at = { x: from.x, y: from.y };
      at[axis] += Math.sign(distance) * i * stride;
      const parts = (i ? placementParts(request, at, map, assets, tile) : first).map((o) => ({
        ...o,
        roomId: room.id,
      }));
      return instance(parts, i);
    });
    const plan = proposal(check, sets, false, undefined, axis);
    if (plan.valid)
      plan.hint = count > 1 ? count + ' copies · Gap ' + gap + ' · Aisle clear' : 'Aisle clear';
    return plan;
  };
}

export function selectionGuide(
  map: Floor,
  assets: AssetIndex,
  tile: number,
  ids: string[],
  whole: boolean
) {
  const sets = groups(map, ids, whole);
  const boxes = sets.map((s) => s.box);
  const selected = new Set(sets.flatMap((s) => s.parts.map((p) => p.id)));
  const rest = { ...map, objects: map.objects.filter((o) => !selected.has(o.id)) };
  const check = placementCheck(rest, assets, tile);
  const near = nearby(rest);
  const move = (delta: Point, snap: boolean) => {
    const test = (d: Point) => {
      const proposed = sets.map(({ parts }) => {
        const moved = translate(parts, d);
        if (whole) {
          const root = moved.find((o) => !o.runtime?.targetObjectId) ?? moved[0];
          const room = rest.rooms.find((r) => pointInRoom(root.position, r));
          for (const o of moved) o.roomId = room?.id;
        }
        return moved;
      });
      const missing = whole && map.rooms.length > 0 && proposed.some((s) => !s[0].roomId);
      return proposal(
        check,
        proposed,
        true,
        missing ? 'Choose a room for the whole setup.' : undefined
      );
    };
    const exact = test(delta);
    if (!sets.length || !whole) return exact;
    const box = bounds(exact.objects);
    const nearby = near(box);
    if (boxes.length === 1) exact.gaps = nearby.gaps;
    const offset = nearby.delta;
    if (!snap || !exact.valid || (!offset.x && !offset.y)) return exact;
    const d = shift(delta, offset);
    if (!d.x && !d.y) return exact;
    const aligned = test(d);
    if (!aligned.valid || aligned.objects.some((o, i) => o.roomId !== exact.objects[i].roomId))
      return exact;
    if (boxes.length === 1) aligned.gaps = near(bounds(aligned.objects)).gaps;
    return { ...aligned, aligned: true, hint: 'Aligned · Aisle clear' };
  };
  const arrange = (action: ArrangeAction) => {
    const axis = action.endsWith('X') ? 'x' : 'y',
      space = action.startsWith('space');
    if (
      sets.length < (space ? 3 : 2) ||
      !whole ||
      new Set(sets.map((s) => s.parts[0].roomId)).size !== 1
    )
      return proposal(check, [], true, 'Select complete setups in the same room.');
    const ordered = [...sets].sort((a, b) => a.box[axis] - b.box[axis]);
    const first = ordered[0].box[axis],
      last = end(ordered[ordered.length - 1].box, axis);
    const free = last - first - boxes.reduce((sum, b) => sum + length(b, axis), 0);
    if (space && free < 0) return proposal(check, [], true, 'Spread the end items farther apart.');
    // Round cumulative gaps so that neither end drifts on an integer grid.
    let pos = first;
    const proposed = ordered.map(({ parts, box }, i) => {
      const next = space ? pos + Math.round((i * free) / (sets.length - 1)) : boxes[0][axis];
      pos += length(box, axis);
      return translate(parts, { x: 0, y: 0, [axis]: next - box[axis] });
    });
    return proposal(check, proposed, true, undefined, space ? axis : cross(axis));
  };
  const copyCheck = placementCheck(map, assets, tile);
  const canCopy = (parts: Part[]) => !copyCheck(parts, parts[0].position).issue;
  return { boxes, move, arrange, canCopy };
}

export function commitArrangement(
  layout: Layout,
  mapId: string,
  plan: Plan
): ObservatoryLayoutEditResult {
  const fail = (message: string) => ({
    changed: false,
    layout,
    message,
    issues: [{ path: 'objects', reason: message }],
  });
  if (!plan.valid) return fail(plan.issue ?? 'Choose another position.');
  if (!plan.move) return placeOfficeAssembly(layout, mapId, plan.objects);
  const next = cloneObservatoryLayout(layout);
  const map = next.world.maps.find((m) => m.id === mapId);
  if (!map) return fail('Select a floor.');
  const edits = new Map(plan.objects.map((o) => [o.id, o]));
  if (
    !map.objects.some((o) => {
      const p = edits.get(o.id);
      return p && (p.position.x !== o.position.x || p.position.y !== o.position.y);
    })
  )
    return fail('Already in position.');
  map.objects = map.objects.map((o) => edits.get(o.id) ?? o);
  next.metadata = { ...next.metadata, status: 'draft', updatedAt: new Date().toISOString() };
  return {
    changed: true,
    layout: next,
    message: 'Moved ' + plan.objects.length + ' parts together.',
    issues: [],
  };
}
