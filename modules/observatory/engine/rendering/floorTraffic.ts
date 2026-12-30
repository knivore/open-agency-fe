import { getOfficeAssets } from '../assets/moduleFullAssetRegistry';
import type { ObservatoryMap } from '../world/layoutTypes';
import { gridToWorldCenter, type ObservatoryGridPoint as Point } from '../world/grid';
import { stairTiles } from '../world/stairs';
import {
  isObservatoryRoomTransitionPoint,
  resolveObservatoryGridPath,
  type ObservatoryObjectInteraction as Slot,
} from './agentBehaviorTargets';
import type { ObservatoryAgentVisualState as State } from './agentVisualState';
import type { ObservatoryRenderedOfficeMap } from './officeMapRenderer';

type Floor = Pick<
  ObservatoryRenderedOfficeMap,
  'syncTravellers' | 'settledTile' | 'landingFree' | 'applyAgentVisualStates'
>;
type Request = { states: State[]; slots: Slot[]; priority: number; order: number };
const same = (a: Point | undefined, b: Point) => a?.x === b.x && a.y === b.y;
const intent = (s: State) => [
  s.agentId,
  s.visit?.purpose,
  s.targetPoint?.x,
  s.targetPoint?.y,
  s.visit?.interaction?.propId,
  s.visit?.interaction?.seatId,
];
const priority = (s: State) =>
  s.visit?.purpose === 'desk'
    ? 0
    : s.visit?.purpose === 'break' || s.visit?.purpose === 'visit'
      ? 2
      : 1;

// The planner selects activities. Only the scene knows whether the previous
// occupant actually got up. Keep these leases local to one mounted floor.
export function createFloorTraffic(map: ObservatoryMap, tile: number, office: Floor) {
  const homes = new Map(map.agents.map((a) => [a.id, a.position]));
  const landings = stairTiles(map, true);
  let order = 0;
  let queue = new Map<string, number>();
  let occupied = new Map<string, Slot>();
  let stalls = new Map<string, { from: Point; count: number }>();
  const foot = (s: Slot) => {
    if (s.cushionPx) return s.cushionPx;
    const center = gridToWorldCenter(s.point, { tileSize: tile });
    return { x: center.x + s.offsetPx.x, y: center.y + s.offsetPx.y };
  };
  function conflicts(a: Slot, b: Slot) {
    if (same(a.point, b.point) || (a.propId && a.propId === b.propId)) return true;
    if (a.seatId && a.seatId === b.seatId && !(a.cushionPx && b.cushionPx)) return true;
    const first = foot(a),
      second = foot(b);
    return Math.abs(first.x - second.x) < tile * 0.9 && Math.abs(first.y - second.y) < tile * 0.6;
  }

  function reserve(states: State[]) {
    const groups = new Map<string, State[]>();
    const held = new Map<string, Slot>();
    for (const state of states) {
      if (state.visit?.reducedMotion) continue;
      const previous = occupied.get(state.agentId);
      if (previous && same(office.settledTile(state.agentId), previous.point))
        held.set(state.agentId, previous);
      if (!state.visit?.interaction) continue;
      const key = state.speechGroupKey
        ? 'group:' + state.speechGroupKey
        : 'person:' + state.agentId;
      const members = groups.get(key) ?? [];
      members.push(state);
      groups.set(key, members);
    }
    const next = new Map<string, number>();
    const requests: Request[] = [];
    for (const [group, members] of groups) {
      // A new line of conversation does not lose the group's place.
      const key = JSON.stringify([group, members.map((s) => JSON.stringify(intent(s))).sort()]);
      const ticket = queue.get(key) ?? ++order;
      next.set(key, ticket);
      requests.push({
        states: members,
        slots: members.map((s) => s.visit!.interaction!),
        priority: Math.min(...members.map(priority)),
        order: ticket,
      });
    }
    queue = next;
    occupied = new Map();
    const waiting = new Set<string>();
    const physical = [...held];
    const claimed: Slot[] = [];
    for (const request of requests.sort((a, b) => a.priority - b.priority || a.order - b.order)) {
      const { states: members, slots } = request;
      const unavailable = slots.some(
        (slot, index) =>
          claimed.some((other) => conflicts(slot, other)) ||
          physical.some(([id, other]) => id !== members[index].agentId && conflicts(slot, other))
      );
      // Reserve the full set in queue order, even if one chair is still busy.
      // An assigned desk is never lent out or redirected by an idle request.
      if (unavailable && request.priority > 0) {
        for (const member of members) waiting.add(member.agentId);
      } else {
        members.forEach((member, i) => occupied.set(member.agentId, slots[i]));
      }
      claimed.push(...slots);
    }
    // Retain the old footprint until departure, but replace the prop when
    // the same occupant switches controls without leaving the tile.
    for (const [id, old] of held) {
      if (!same(occupied.get(id)?.point, old.point)) occupied.set(id, old);
    }
    return waiting;
  }

  function apply(states: State[]) {
    office.syncTravellers(states);
    const waiting = reserve(states);
    const detours: string[] = [];
    const silent = new Set<string>();
    const next = new Map<string, { from: Point; count: number }>();
    const reserved = states.flatMap((s) =>
      [s.targetPoint, office.settledTile(s.agentId)].filter((p): p is Point => !!p)
    );
    function redirect(s: State, p: Point, reason: string): State {
      if (s.speechGroupKey) silent.add(s.speechGroupKey);
      return {
        agentId: s.agentId,
        status: s.status,
        attention: s.attention,
        entry: s.entry,
        action: 'idle',
        movementKey: JSON.stringify([reason, s.agentId, p.x, p.y]),
        targetPoint: p,
        visit: { purpose: 'visit', reducedMotion: false },
      };
    }
    const transit = (point: Point) =>
      landings.some((p) => same(p, point)) ||
      map.rooms.some((r) => isObservatoryRoomTransitionPoint(r, point));
    const result = states.map((s) => {
      const from = office.settledTile(s.agentId),
        goal = s.targetPoint;
      if (!s.visit || !goal || s.visit.reducedMotion || s.visit.purpose === 'stairs') return s;
      if (waiting.has(s.agentId)) {
        let hold = homes.get(s.agentId) ?? from ?? s.entry?.position;
        // A guest has no desk here. Clear a stair approach before waiting.
        if (hold && transit(hold)) {
          const origin = hold;
          const path = resolveObservatoryGridPath(
            map,
            origin,
            goal,
            getOfficeAssets(),
            reserved.filter((p) => !same(p, origin) && !same(p, goal)),
            tile
          );
          hold = path.find((p) => !same(p, goal) && !transit(p) && office.landingFree(p)) ?? origin;
        }
        if (hold) reserved.push(hold);
        return redirect(s, hold ?? goal, 'queue');
      }
      if (!from || same(from, goal)) return s;
      const key = JSON.stringify(intent(s));
      const last = stalls.get(key);
      const count = last && same(last.from, from) ? last.count + 1 : 1;
      next.set(key, { from, count });
      // Give the renderer first refusal, including its head-on passing rules.
      // Only replan a stationary, unresolved stride, never an in-flight tween.
      if (count % 3 !== 0) return s;
      const assets = getOfficeAssets();
      const direct = resolveObservatoryGridPath(map, from, goal, assets, [], tile);
      const busy = direct
        .slice(0, 3)
        .filter(
          (p) =>
            !same(p, goal) && (!office.landingFree(p) || reserved.some((other) => same(p, other)))
        );
      if (!busy.length) return s;
      const avoid = reserved.filter((p) => !same(p, from) && !same(p, goal));
      const path = resolveObservatoryGridPath(
        map,
        from,
        goal,
        assets,
        [...avoid, ...busy, ...landings],
        tile
      );
      const step = path[0];
      if (path.length < 2 || !office.landingFree(step) || transit(step)) return s;
      detours.push(s.agentId);
      reserved.push(step);
      return redirect(s, step, 'detour');
    });
    stalls = next;
    // A partial group could otherwise appear ready and set the table early.
    const resolved = silent.size
      ? result.map((s) =>
          s.speechGroupKey && silent.has(s.speechGroupKey)
            ? { ...s, speechGroupKey: undefined, speechMessage: undefined, speechKey: undefined }
            : s
        )
      : result;
    office.applyAgentVisualStates(resolved);
    return { waiting: [...waiting], detours };
  }
  return { apply };
}
