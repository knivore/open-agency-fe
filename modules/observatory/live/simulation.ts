import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';
import type { ObservatoryMap, ObservatoryObject } from '../engine/world/layoutTypes';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import {
  isObservatoryRoomTransitionPoint,
  isObservatorySeat,
  pickObservatoryRoomRoamPoint,
  observatorySeatContact,
  resolveObservatoryObjectInteraction,
  resolveObservatoryGridPath,
  type ObservatoryObjectInteraction as Slot,
} from '../engine/rendering/agentBehaviorTargets';
import type { Work } from './activity';

type Station = { object: ObservatoryObject; slot: Slot };
type Intention = NonNullable<State['visit']>['purpose'];
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const role = (object: ObservatoryObject) => object.runtime?.role ?? '';
const reviewRoles = new Set([
  'planning-surface',
  'project-board',
  'visitor-desk',
  'reading-table',
  'presentation',
  'video-link',
]);
const breakRoles = new Set([
  'pantry-counter',
  'pantry-fridge',
  'pantry-snacks',
  'break-table',
  'reference',
  'filing',
  'refreshments',
  'reading-table',
  'activity-seat',
  'sofa',
]);
export const handoffWindow = 30000;
// Allow a pair to cross the longest office corridor and still spend time together.
const meetingRange = 40;

export function activeHandoff(work: Work, now: number) {
  const edge = work.handoff;
  if (!edge || work.agentId !== edge.to || work.approval || work.status !== 'running') return;
  const age = now - Date.parse(edge.timestamp);
  // Replay still feeds the activity log. Only a recent, confirmed edge animates the floor.
  if (age >= -2000 && age < (edge.completed ? 4500 : handoffWindow)) return edge;
}

export function directorTargets(work: Work[], now: number) {
  const candidates = work.filter((w) => w.agentId);
  const rank = (w: Work) =>
    w.approval ? 0 : activeHandoff(w, now) ? 1 : w.status === 'running' ? 2 : 3;
  return [
    ...new Set(
      candidates
        .sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key))
        .map((w) => w.agentId!)
    ),
  ];
}

// Compile furniture contacts once per layout and roster. No React, Phaser or network
// dependencies are needed to replay the same activity against another floor plan.
export function createFloorSimulation(
  map: ObservatoryMap,
  ids: Map<string, string>,
  assetsById: Map<string, ObservatoryAssetDefinition>,
  tileSize: number
) {
  const homes = map.agents.map((a) => a.position);
  const people = map.agents.map((a) => ids.get(a.id)!);
  const assigned = new Set(map.agents.map((a) => a.runtime?.targetObjectId));
  const reservedSeats = map.objects
    .filter(isObservatorySeat)
    .map((o) => observatorySeatContact(o, assetsById, tileSize).point);
  const homeSlots = map.agents.map((a) => {
    const home = map.objects.find((o) => o.id === a.runtime?.targetObjectId);
    if (!home) return;
    const seat = map.objects.find(
      (o) =>
        o.runtime?.targetObjectId === home.id &&
        isObservatorySeat(o) &&
        same(observatorySeatContact(o, assetsById, tileSize).point, a.position)
    );
    const slot = resolveObservatoryObjectInteraction(map, seat ?? home, {
      assetsById,
      tileSize,
      seed: ids.get(a.id),
      occupiedPoints: homes.filter((p) => p !== a.position),
    });
    return slot && same(slot.point, a.position) ? slot : undefined;
  });
  const foot = (slot: Slot) => ({
    x: (slot.point.x + 0.5) * tileSize + slot.offsetPx.x,
    y: (slot.point.y + 0.5) * tileSize + slot.offsetPx.y,
  });
  const homeFeet = homes.map((p, i) =>
    homeSlots[i] ? foot(homeSlots[i]!) : { x: (p.x + 0.5) * tileSize, y: (p.y + 0.5) * tileSize }
  );
  const stations: Station[] = [];
  for (const object of map.objects) {
    if (
      assigned.has(object.id) ||
      object.runtime?.targetObjectId ||
      !(breakRoles.has(role(object)) || reviewRoles.has(role(object)))
    )
      continue;
    const seats = map.objects.filter(
      (o) => o.runtime?.targetObjectId === object.id && isObservatorySeat(o)
    );
    for (const target of seats.length ? seats : [object]) {
      const slot = resolveObservatoryObjectInteraction(map, target, {
        assetsById,
        tileSize,
        occupiedPoints: homes,
        occupiedFootPositions: homeFeet,
      });
      if (!slot || (isObservatorySeat(target) && slot.seatId !== target.id)) continue;
      if (!slot.seatId && reservedSeats.some((p) => same(p, slot.point))) continue;
      if (map.rooms.some((room) => isObservatoryRoomTransitionPoint(room, slot.point))) continue;
      stations.push({ object, slot });
    }
  }
  // Validate reachability against all home desks. Reuse distances across stream bursts.
  const lengths = new Map<string, number>();
  function steps(i: number, { slot: { point: p } }: Pick<Station, 'slot'>) {
    const key = i + ':' + p.x + ',' + p.y;
    if (!lengths.has(key)) {
      const path = resolveObservatoryGridPath(
        map,
        homes[i],
        p,
        assetsById,
        homes.filter((_, j) => i !== j),
        tileSize
      );
      lengths.set(key, path.length || Infinity);
    }
    return lengths.get(key)!;
  }
  return (
    work: Work[],
    now: number,
    elapsed: number,
    reducedMotion: boolean,
    {
      visitor,
      travellers,
      reserved,
    }: {
      visitor?: string;
      travellers?: ReadonlySet<string>;
      reserved?: Slot[];
    } = {}
  ) => {
    const tasks = people.map(
      (id) => work.find((w) => w.agentId === id && w.approval) ?? work.find((w) => w.agentId === id)
    );
    // A later departure must not move an earlier guest to a different chair.
    const taken: Slot[] = [...(reserved ?? [])];
    const visits = new Map<
      number,
      { purpose: Intention; slot?: Slot; message?: string; key?: string; group?: string }
    >();
    function free(slot: Slot) {
      const a = foot(slot);
      return !taken.some((other) => {
        const b = foot(other);
        return (
          same(slot.point, other.point) ||
          (Math.abs(a.x - b.x) < tileSize * 0.9 && Math.abs(a.y - b.y) < tileSize * 0.6)
        );
      });
    }
    function options(i: number, roles: Set<string>, limit: number) {
      return stations
        .filter(
          (s) =>
            roles.has(role(s.object)) && free(s.slot) && distance(homes[i], s.slot.point) <= limit
        )
        .sort((a, b) => distance(homes[i], a.slot.point) - distance(homes[i], b.slot.point));
    }
    // A pending decision takes priority over both meetings and ambient visits.
    for (const [i, task] of tasks.entries()) {
      if (!task?.approval || reducedMotion) continue;
      const station = options(i, reviewRoles, 24).find((s) => steps(i, s) <= 24);
      if (station) {
        visits.set(i, { purpose: 'review', slot: station.slot });
        taken.push(station.slot);
      }
    }
    for (const task of work) {
      const edge = activeHandoff(task, now);
      if (!edge) continue;
      const from = people.indexOf(edge.from),
        to = people.indexOf(edge.to);
      if (from === -1 && to === -1) continue;
      const key = task.key + ':' + edge.sequence;
      const available = (i: number) =>
        i >= 0 && !travellers?.has(people[i]) && !visits.has(i) && (!tasks[i] || tasks[i] === task);
      const local = available(from) && available(to);
      let paired = false;
      if (local && !reducedMotion && !edge.completed) {
        // Reserve two contacts at the same table atomically. If it cannot seat both,
        // a remote exchange is more accurate than moving a single agent to a meeting.
        const tables = options(from, reviewRoles, meetingRange).filter((s) => s.slot.seatId);
        let best: { first: Station; second: Station; cost: number } | undefined;
        for (const first of tables) {
          if (steps(from, first) > meetingRange) continue;
          taken.push(first.slot);
          for (const second of tables) {
            if (second.object !== first.object || !free(second.slot)) continue;
            const a = steps(from, first),
              b = steps(to, second);
            if (b > meetingRange) continue;
            const cost = Math.max(a, b) + (a + b) * 0.2;
            if (!best || cost < best.cost) best = { first, second, cost };
          }
          taken.pop();
        }
        if (best) {
          const { first, second } = best;
          taken.push(first.slot, second.slot);
          visits.set(from, {
            purpose: 'handoff',
            slot: first.slot,
            key,
            group: key,
            message: 'Handoff',
          });
          visits.set(to, {
            purpose: 'handoff',
            slot: second.slot,
            key,
            group: key,
            message: 'Receiving',
          });
          paired = true;
        }
      }
      if (!paired) {
        if (available(from))
          visits.set(from, {
            purpose: 'remote',
            key,
            message: edge.completed ? 'Handed off' : 'Sending',
          });
        if (available(to))
          visits.set(to, {
            purpose: 'remote',
            key,
            message: edge.completed ? 'Received' : 'Receiving',
          });
      }
    }
    // A guest uses a real unassigned contact, after approvals and handoffs.
    // They never acquire a workstation or displace its owner.
    if (visitor && !reducedMotion) {
      const i = people.indexOf(visitor);
      if (i >= 0 && !tasks[i] && !visits.has(i)) {
        const shared = options(i, new Set([...breakRoles, ...reviewRoles]), 32).filter(
          (s) => steps(i, s) <= 32
        );
        const place =
          shared.find((s) => s.slot.seatId && role(s.object) === 'break-table') ??
          shared.find((s) => s.slot.seatId) ??
          shared[0];
        if (place) {
          visits.set(i, { purpose: 'visit', slot: place.slot });
          taken.push(place.slot);
        }
      }
    }
    // Reconstruct bookings in departure order. If an earlier visitor leaves
    // midway through a later break, the later visitor must keep their original
    // destination. Resolve work and reviews first so they can preempt a break.
    const stagger = 6500;
    const duration = 21000;
    const cycle = Math.max(60000, (people.length - 1) * stagger + duration + 1000);
    if (!reducedMotion && elapsed >= 6000) {
      const turn = Math.floor((elapsed - 6000) / cycle);
      const phase = (elapsed - 6000) % cycle;
      const bookings = new Map<number, Slot>();
      const prioritySlots = taken.length;
      function reserveBreak(i: number, slot: Slot) {
        bookings.set(i, slot);
        if (phase - i * stagger <= duration) visits.set(i, { purpose: 'break', slot });
      }
      for (const [i, id] of people.entries()) {
        if (phase < i * stagger) break;
        if (tasks[i] || visits.has(i) || id === visitor || travellers?.has(id)) continue;
        // Test availability at this agent's departure, even when the UI
        // first opens partway through a cycle or skips a clock tick.
        taken.length = prioritySlots;
        for (const [j, slot] of bookings) {
          if ((i - j) * stagger <= duration) taken.push(slot);
        }
        const candidates = options(i, breakRoles, 23);
        const start =
          (turn + Array.from(id).reduce((sum, c) => sum + c.charCodeAt(0), 0)) %
          Math.max(1, candidates.length);
        // In the smaller meeting rooms the only other fixture within reach
        // can already be taken. Use a spare table seat before an empty tile.
        const place =
          [...candidates.slice(start), ...candidates.slice(0, start)].find(
            (s) => steps(i, s) <= 23
          ) ??
          options(i, reviewRoles, 23).find(
            (s) => role(s.object) === 'planning-surface' && s.slot.seatId && steps(i, s) <= 23
          );
        if (place) {
          reserveBreak(i, place.slot);
        } else {
          // A custom room can have no tagged leisure furniture. Give the agent
          // a short walk within their own room, away from seats and thresholds.
          const room = map.rooms.find((r) => r.id === map.agents[i].roomId);
          if (!room) continue;
          const point = pickObservatoryRoomRoamPoint(map, room, {
            seed: id + ':' + turn,
            assetsById,
            tileSize,
            avoidTransitions: true,
            occupiedPoints: [...reservedSeats, ...homes, ...taken.map((s) => s.point)],
            occupiedFootPositions: [...homeFeet, ...taken.map(foot)],
          });
          if (!point) continue;
          const slot: Slot = {
            point,
            objectId: '',
            direction: 'down',
            action: 'idle',
            offsetPx: { x: 0, y: 0 },
          };
          if (steps(i, { slot }) > 23) continue;
          reserveBreak(i, slot);
        }
      }
    }
    return map.agents.map((agent, i): State => {
      const task = tasks[i],
        visit = visits.get(i),
        slot = visit?.slot ?? homeSlots[i];
      const blocked =
        task && (task.approval || task.status.startsWith('waiting') || task.status === 'paused');
      const point = slot?.point ?? homes[i];
      const purpose = visit?.purpose ?? 'desk';
      return {
        agentId: agent.id,
        status: blocked ? 'blocked' : task?.status === 'running' ? 'working' : 'idle',
        attention: task?.approval ? 'approval' : undefined,
        movementKey: JSON.stringify([agent.id, purpose, point.x, point.y, slot?.objectId]),
        visit: { purpose, interaction: slot, reducedMotion },
        targetPoint: point,
        targetObjectId: slot?.objectId,
        direction: slot?.direction,
        action:
          purpose === 'remote'
            ? 'phone'
            : purpose === 'review'
              ? 'reading'
              : (slot?.action ?? 'idle'),
        speechGroupKey: visit?.group,
        speechKey: visit?.key,
        speechMessage: visit?.message,
        speechTone: 'planning',
        speechDurationMs: 3200,
      };
    });
  };
}
