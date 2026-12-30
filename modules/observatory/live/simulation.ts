import type { Habits } from './officeHabits';
import { indexAgents } from './agentIndex';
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

import { cushionApproaches, furnitureOnFloor, furnitureContact } from '../engine/rendering/furnitureContacts';
type Station = { object: ObservatoryObject; slot: Slot; idle: Slot[] };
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
export type IdleVisit = { turn: number; hosts: ReadonlySet<string> };
const socialRoles = new Set(['break-table', 'reading-table', 'planning-surface']);

// Match the local break window when choosing a traveller. Do not redirect
// someone who is already on their way to a nearby facility.
const stagger = 6500;
const duration = 21000;
// The far rack in the operations room is more than 23 steps from the
// nearest occupied desk on a small roster. At 385 ms/tile, 32 leaves 8 s to interact.
const breakRange = 32;
export function breakSchedule(count: number, elapsed: number) {
  const cycle = Math.max(60000, (count - 1) * stagger + duration + 1000);
  const turn = Math.floor((elapsed - 6000) / cycle);
  const phase = (elapsed - 6000) % cycle;
  return {
    turn,
    phase,
    active: (i: number) => phase >= i * stagger && phase - i * stagger <= duration,
  };
}

export const handoffWindow = 30000;
// Allow a pair to cross the longest office corridor and still spend time together.
const meetingRange = 40;

export function workVisuals(task?: Work): Pick<State, 'status' | 'attention'> {
  const blocked =
    task && (task.approval || task.status.startsWith('waiting') || task.status === 'paused');
  return {
    status: blocked ? 'blocked' : task?.status === 'running' ? 'working' : 'idle',
    attention: task?.approval ? 'approval' : undefined,
  };
}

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
  // Keep the ranked event with its subject. Looking up the agent again in the
  // unsorted feed can frame an ordinary run instead of a pending review.
  return indexAgents(candidates.sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key)));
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
  const foot = (slot: Slot) =>
    slot.cushionPx ?? {
      x: (slot.point.x + 0.5) * tileSize + slot.offsetPx.x,
      y: (slot.point.y + 0.5) * tileSize + slot.offsetPx.y,
    };
  const homeFeet = homes.map((p, i) =>
    homeSlots[i] ? foot(homeSlots[i]!) : { x: (p.x + 0.5) * tileSize, y: (p.y + 0.5) * tileSize }
  );
  const stations: Station[] = [];
  const optionsFor = furnitureOnFloor(map, assetsById);
  for (const object of map.objects) {
    if (assigned.has(object.id) || object.runtime?.targetObjectId) continue;
    // Keep unoccupied workstations available for roster changes. Themed
    // stations explicitly marked as activities can also host a break.
    if (role(object) === 'workstation') continue;
    const interactions = optionsFor(object);

    if (!interactions.length && !reviewRoles.has(role(object))) continue;
    const seats = map.objects.filter(
      (o) => o.runtime?.targetObjectId === object.id && isObservatorySeat(o)
    );
    // Each cushion needs a separate approach. Never reserve two visitors
    // against one aisle tile or project a second seat onto a narrow chair.
    const sofa = interactions.find((o) => o.action.extraAnchors)?.action;
    const cushions = cushionApproaches(object, sofa);
    const targets = seats.length ? seats : cushions.map(() => object);
    for (const [index, target] of targets.entries()) {
      const cushion = cushions[index];
      const slot = resolveObservatoryObjectInteraction(map, target, {
        assetsById,
        tileSize,
        occupiedPoints: homes,
        occupiedFootPositions: homeFeet,
        acceptStandingPoint: (p, bounds) => {
          if (cushion && !cushion.accepts(p, bounds)) return false;
          // Don't pick a door, another chair or the back of a fridge just
          // because the front contact is taken. Other objects may use a side.
          if (interactions[0]?.action.contact === 'front' && p.y !== bounds.y + bounds.height)
            return false;
          if (reservedSeats.some((seat) => same(p, seat))) return false;
          if (map.stairs?.some((s) => p.y === s.y && p.x >= s.x && p.x < s.x + s.width))
            return false;
          return !map.rooms.some((r) => isObservatoryRoomTransitionPoint(r, p));
        },
      });
      if (!slot || (isObservatorySeat(target) && slot.seatId !== target.id)) continue;
      if (!slot.seatId && reservedSeats.some((p) => same(p, slot.point))) continue;
      if (map.rooms.some((room) => isObservatoryRoomTransitionPoint(room, slot.point))) continue;
      const idle = interactions
        .map((option) => furnitureContact(slot, object, option, assetsById, tileSize, cushion))
        .filter((contact): contact is Slot => !!contact);
      stations.push({ object, slot, idle });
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
      outing,
      travellers,
      habits,
      reserved,
    }: {
      visitor?: string;
      outing?: IdleVisit;
      travellers?: ReadonlySet<string>;
      habits?: Habits;
      reserved?: Slot[];
    } = {}
  ) => {
    const assignments = indexAgents(work);
    const tasks = people.map((id) => assignments.get(id));
    // A later departure must not move an earlier guest to a different chair.
    const taken: Slot[] = [...(reserved ?? [])];
    const visits = new Map<
      number,
      {
        purpose: Intention;
        slot?: Slot;
        message?: string;
        key?: string;
        group?: string;
      }
    >();
    function free(slot: Slot) {
      const a = foot(slot);
      return !taken.some((other) => {
        const b = foot(other);
        return (
          same(slot.point, other.point) ||
          (slot.propId && slot.propId === other.propId) ||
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
    function idleOptions(i: number, turn: number, limit: number, favorites?: readonly string[]) {
      const result: Station[] = [];
      for (const station of stations) {
        if (distance(homes[i], station.slot.point) > limit) continue;
        const slots = station.idle;
        // Some counters support several gestures at the same contact.
        let preferred: Slot | undefined;
        for (const action of favorites ?? []) {
          preferred = slots.find((slot) => slot.furniture?.id === action && free(slot));
          if (preferred) break;
        }
        if (preferred) {
          result.push({ ...station, slot: preferred });
          continue;
        }
        // Rotate gestures without changing the contact midway through a visit.
        for (let j = 0; j < slots.length; j++) {
          const slot = slots[(turn + j) % slots.length];
          if (!free(slot)) continue;
          result.push({ ...station, slot });
          break;
        }
      }
      return result.sort(
        (a, b) => distance(homes[i], a.slot.point) - distance(homes[i], b.slot.point)
      );
    }
    const inProject = (task: Work, s: Station) =>
      task.project?.floor === map.id && task.project.room === s.object.roomId;
    function tablePair(from: number, to: number, tables: Station[], limit = meetingRange) {
      let best: { first: Station; second: Station; cost: number } | undefined;
      for (const first of tables) {
        if (steps(from, first) > limit) continue;
        taken.push(first.slot);
        for (const second of tables) {
          if (second.object !== first.object || !free(second.slot)) continue;
          const a = steps(from, first),
            b = steps(to, second);
          if (b > limit) continue;
          const cost = Math.max(a, b) + (a + b) * 0.2;
          if (!best || cost < best.cost) best = { first, second, cost };
        }
        taken.pop();
      }
      return best;
    }
    // A pending decision takes priority over both meetings and ambient visits.
    for (const [i, task] of tasks.entries()) {
      if (!task?.approval || reducedMotion) continue;
      const available = options(i, reviewRoles, 24);
      const station =
        available.find((s) => inProject(task, s) && steps(i, s) <= 24) ??
        available.find((s) => steps(i, s) <= 24);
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
        const best =
          tablePair(
            from,
            to,
            tables.filter((s) => inProject(task, s))
          ) ?? tablePair(from, to, tables);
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
        // A casual chat has no execution or handoff. Only show the greetings
        // once the renderer has both people seated at this same table.
        if (outing?.hosts.size) {
          const tables = options(i, socialRoles, 32).filter((s) => s.slot.seatId);
          const pantry = tables.filter((s) => role(s.object) === 'break-table');
          for (const host of outing.hosts) {
            const j = people.indexOf(host);
            if (j < 0 || i === j || tasks[j] || visits.has(j) || travellers?.has(host)) continue;
            const pair = tablePair(i, j, pantry) ?? tablePair(i, j, tables);
            if (!pair) continue;
            const key = 'chat:' + visitor + ':' + elapsed;
            visits.set(i, {
              purpose: 'visit',
              slot: pair.first.slot,
              key,
              group: key,
              message: 'Hi!',
            });
            visits.set(j, {
              purpose: 'visit',
              slot: pair.second.slot,
              key,
              group: key,
              message: 'Hey!',
            });
            taken.push(pair.first.slot, pair.second.slot);
            break;
          }
        }
        if (!visits.has(i)) {
          // A manual visitor needs the same chair, prop and cushion contacts
          // as a scheduled guest. Prefer a shared table for a manual visit.
          const shared = idleOptions(i, Math.floor((outing?.turn ?? 0) / 3), 32).filter(
            (s) => steps(i, s) <= 32
          );
          const pantry = shared.filter((s) => s.slot.furniture?.group === 'pantry');
          const facilities = shared.filter(
            (s) => s.slot.furniture?.group !== 'pantry' && role(s.object) !== 'break-table'
          );
          const choices = outing && outing.turn % 3 === 2 ? facilities : pantry;
          const place =
            (outing && choices.length
              ? choices[Math.floor(outing.turn / 3) % choices.length]
              : undefined) ??
            shared.find((s) => s.slot.seatId && role(s.object) === 'break-table') ??
            shared.find((s) => s.slot.seatId) ??
            shared[0];
          if (place) {
            visits.set(i, {
              purpose: 'visit',
              slot: place.slot,
              key: outing ? 'break:' + visitor + ':' + elapsed : undefined,
            });
            taken.push(place.slot);
          }
        }
      }
    }
    // Reconstruct bookings in departure order. If an earlier visitor leaves
    // midway through a later break, the later visitor must keep their original
    // destination. Resolve work and reviews first so they can preempt a break.
    if (!reducedMotion && elapsed >= 6000) {
      const { turn, phase, active } = breakSchedule(people.length, elapsed);
      const bookings = new Map<number, Slot>();
      const paired = new Set<number>();
      const prioritySlots = taken.length;
      function reserveBreak(i: number, slot: Slot) {
        bookings.set(i, slot);
        if (active(i))
          visits.set(i, { purpose: 'break', slot, key: 'break:' + people[i] + ':' + turn });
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
        const habit = habits?.get(id);
        const interests = turn % 3 !== 2 ? habit?.interests : undefined;
        const candidates = idleOptions(i, turn, breakRange, interests);
        // Only pair guests whose breaks overlap long enough for a conversation.
        // A familiar face can be a seat or two away in the departure order.
        const peer = habit?.partner && turn % 4 === 0 ? people.indexOf(habit.partner) : -1;
        const familiar = peer >= 0 && Math.abs(peer - i) <= 2;
        const buddy = familiar && peer < i ? peer : turn % 4 === 1 && i % 2 === 1 ? i - 1 : -1;
        // Occasionally join a colleague. Reconstruct from departure-time
        // bookings so a partner finishing early never moves the second guest.
        if (buddy >= 0 && !paired.has(buddy)) {
          const first = bookings.get(buddy);
          const partner =
            first?.furniture?.shared &&
            first.seatId &&
            candidates.find(
              (s) =>
                s.slot.objectId === first.objectId &&
                s.slot.seatId &&
                s.slot.furniture?.shared &&
                steps(i, s) <= breakRange
            );
          if (partner) {
            reserveBreak(i, partner.slot);
            paired.add(buddy);
            paired.add(i);
            const host = visits.get(buddy),
              guest = visits.get(i);
            if (host && guest) {
              const group = 'shared:' + turn + ':' + i;
              [host, guest].forEach((v, n) => {
                v.group = group;
                v.key = group + ':' + n;
                // Speech is only shown when both actors have arrived. Clone
                // the action to keep the catalog and later visits unchanged.
                v.slot = {
                  ...v.slot!,
                  furniture: { ...v.slot!.furniture!, message: first.furniture!.shared![n] },
                };
              });
            }
            continue;
          }
        }
        // Aim for two reachable seats before the first guest sets off.
        // Only claim their own seat. Real work may still call the other away.
        const guest =
          familiar && peer > i ? peer : habits && turn % 4 === 1 && i % 2 === 0 ? i + 1 : -1;
        if (guest > i && guest < people.length && !tasks[guest]) {
          const together = tablePair(
            i,
            guest,
            candidates.filter((s) => s.slot.seatId && s.slot.furniture?.shared),
            breakRange
          );
          if (together) {
            reserveBreak(i, together.first.slot);
            continue;
          }
        }
        const start =
          (turn + Array.from(id).reduce((sum, c) => sum + c.charCodeAt(0), 0)) %
          Math.max(1, candidates.length);
        const choices = [...candidates.slice(start), ...candidates.slice(0, start)];
        if (habit) {
          // Keep occasional exploratory rounds and always respect free contacts,
          // existing reservations and the normal path length limit.
          const score = ({ slot }: Station) => {
            if (turn % 3 === 1 && habit.seat && habit.seat === slot.seatId) return 1;
            const rank = interests?.indexOf(slot.furniture?.id ?? '') ?? -1;
            return rank < 0 ? 0 : 1 / (rank + 2);
          };
          choices.sort((a, b) => score(b) - score(a));
        }
        // In the smaller meeting rooms the only other fixture within reach
        // can already be taken. Use a spare table seat before an empty tile.
        const place =
          choices.find((s) => steps(i, s) <= breakRange) ??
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
      const point = slot?.point ?? homes[i];
      const purpose = visit?.purpose ?? 'desk';
      return {
        agentId: agent.id,
        ...workVisuals(task),
        movementKey: JSON.stringify([agent.id, purpose, point.x, point.y, slot?.objectId]),
        visit: { purpose, interaction: slot, reducedMotion },
        targetPoint: point,
        targetObjectId: slot?.propId ?? slot?.objectId,
        direction: slot?.direction,
        action:
          purpose === 'remote'
            ? 'phone'
            : purpose === 'review'
              ? 'reading'
              : (slot?.action ?? 'idle'),
        speechGroupKey: visit?.group,
        speechKey: visit?.key,
        speechMessage: visit?.message ?? slot?.furniture?.message,
        speechTone: slot?.furniture
          ? slot.furniture.group === 'pantry'
            ? 'pantry'
            : 'storage'
          : purpose === 'visit'
            ? 'chat'
            : 'planning',
        speechDurationMs: purpose === 'break' ? 2300 : 3200,
      };
    });
  };
}
