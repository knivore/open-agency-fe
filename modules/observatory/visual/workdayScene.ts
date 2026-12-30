import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { inspectBuilding } from '../studio/inspect';
import { dayRoutes } from '../studio/routes';
import { floorReport, tileCounts } from '../studio/shiftReport';
import { simulateDay } from '../world-sim/day';
import { crowd } from './crowd';
import { aisle } from './aisle';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';
import { createFloorTraffic } from '../engine/rendering/floorTraffic';
import { worldToGrid } from '../engine/world/grid';
import { floorStates } from '../live/floorTravel';
import { floors, office, tileFor } from './stage';
import { rehearse, strip } from './rehearsal';
import { same } from './itinerary';
import { staff, workflow, pressure, recallBetween } from './workday';
import { breakPreview } from './breakPreview';
export { officeVersion } from './stage';
export const names = Object.keys(floors);
export function inspect() {
  return { reports: [], catalogue: [], recall: recallBetween(office, tileFor(office[0])) };
}

// Isolate each variant to exercise its own contacts even if a mixed layout
// also exists as an upper floor in another building.
function study(map: (typeof floors)[string], tileSize: number) {
  const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
  const report = inspectBuilding(
    {
      schemaVersion: 1,
      world: { id: 'study', name: 'Workday', maps: [map], grid: { size: map.size, tileSize } },
    },
    assets
  );
  const routes = dayRoutes(report);
  const people = 30;
  const day = simulateDay(routes, { schedule: 'shift', people, samples: 0 });
  const { rooms, furniture, advice, tips, entries } = floorReport(report, day, 0, people, routes);
  return {
    ...map.size,
    people,
    returned: day.returned,
    visits: day.visits,
    entries,
    movement: tileCounts(day.movement, 0),
    rooms: rooms.map(({ name, visits }) => ({ name, visits })),
    furniture: furniture.map(({ label, room, visits, blocked, diverted }) => ({
      label,
      room,
      visits,
      blocked,
      diverted,
    })),
    advice: [
      ...advice,
      ...tips.map(
        ({ item, reason, advice }) =>
          item.room + ' · ' + item.label + ' · ' + reason + '. ' + advice
      ),
    ],
  };
}

export async function capture(name: string) {
  const map = floors[name],
    tile = tileFor(map);
  const roster = staff(map, tile, 2);
  const { floor, simulate, clock, ids } = roster;
  const preview = breakPreview(roster);
  const load = pressure(map, tile);
  const start = performance.now();
  const peak = await crowd(map, tile, load.at(-1)!.placed);
  const film = strip(3);
  const ctx = await rehearse(floor, tile, floor.agents);
  const traffic = createFloorTraffic(floor, tile, ctx.office);
  const stages = ['Desk', 'Break', 'Recalled', 'Handoff', 'Approval', 'Home'];
  const queueStages = ['Requested', 'In use', 'Waiting', 'Released', 'Next turn', 'Home'];
  const metrics = {
    peak,
    mode: preview.mode,
    pressure: load,
    steps: 0,
    waitPulses: 0,
    detours: 0,
    elapsedMs: 0,
  };
  const positions = floor.agents.map((a) => a.position);
  function apply(states: State[]) {
    const pulse = traffic.apply(states);
    metrics.waitPulses += pulse.waiting.length;
    metrics.detours += pulse.detours.length;
  }
  function walk(states: State[], requests = states) {
    ctx.walk(
      states,
      (current) => {
        current.forEach((p, i) => {
          const next = worldToGrid(p, { tileSize: tile });
          if (!same(positions[i], next)) metrics.steps++;
          positions[i] = next;
        });
      },
      () => apply(requests)
    );
    ctx.tick(6);
    apply(requests);
  }
  function sample(stage: string, index: number) {
    const center = ctx.ground(floor.agents[index].id);
    film.sample(ctx, { ...center, y: center.y - tile * 0.75 }, stage, tile * 5);
  }
  let handoff: State[];
  try {
    const flow = workflow();
    const plan = (t: number) => floorStates(floor, simulate, flow.work(), clock(t), []);
    const home = plan(0);
    const rest = preview.states([]);
    const first = rest.findIndex((s) => s.visit?.purpose === 'break' && s.visit.interaction);
    if (first === -1) throw Error('No reachable break contact');
    const other = 1 - first;
    const sender = ids.get(rest[first].agentId)!,
      receiver = ids.get(rest[other].agentId)!;
    walk(home);
    sample(stages[0], first);
    walk(rest);
    sample(stages[1], first);
    flow.send('task.started', sender, 9);
    const recalled = preview.states(flow.work());
    if (recalled[first].status !== 'working' || recalled[first].visit?.purpose !== 'desk')
      throw Error('Missed work recall');
    walk(recalled);
    sample(stages[2], first);
    flow.send('handoff.requested', receiver, 10, sender);
    handoff = plan(10000);
    if (!handoff.every((s) => s.visit?.purpose === 'handoff' || s.visit?.purpose === 'remote'))
      throw Error('Partial handoff');
    walk(handoff);
    sample(stages[3], other);
    flow.send('approval.requested', receiver, 11);
    const approval = plan(11000);
    if (approval[other].attention !== 'approval' || approval[other].status !== 'blocked')
      throw Error('Lost approval');
    walk(approval);
    sample(stages[4], other);
    flow.send('approval.granted', receiver, 12);
    flow.send('execution.completed', receiver, 13);
    if (flow.work().length) throw Error('Stale run');
    walk(home);
    sample(stages[5], other);

    // Compete for the same real contact from two distinct homes. Keep
    // requesting it until the previous occupant physically vacates it.
    const resource = rest[first];
    const contenders = home.map((s) => ({
      ...resource,
      agentId: s.agentId,
      movementKey: 'use:' + s.agentId,
      speechGroupKey: undefined,
      speechKey: undefined,
      speechMessage: undefined,
    }));
    const requests = [contenders[first], contenders[other]];
    const using = home.slice();
    using[first] = contenders[first];
    const next = home.slice();
    next[other] = contenders[other];
    apply(requests);
    sample(queueStages[0], first);
    walk(using, requests);
    sample(queueStages[1], first);
    apply([...requests].reverse());
    sample(queueStages[2], other);
    if (
      !metrics.waitPulses ||
      !same(ctx.office.settledTile(home[other].agentId), home[other].targetPoint!)
    )
      throw Error('Queue order changed');
    apply(next);
    ctx.tick(3);
    sample(queueStages[3], first);
    walk(next);
    sample(queueStages[4], other);
    walk(home);
    sample(queueStages[5], other);
    if (!floor.agents.every((a) => same(ctx.office.settledTile(a.id), a.position)))
      throw Error('Missing resident');
  } finally {
    ctx.close();
  }
  const crossing = await aisle(map, tile, film);
  metrics.steps += crossing.steps;
  metrics.detours += crossing.detours;
  metrics.elapsedMs = performance.now() - start;
  return {
    ...film.finish(),
    hidden: [],
    metrics: { ...metrics, shift: study(map, tile) },
    stages,
    rows: [
      {
        label:
          preview.mode +
          ' · ' +
          (handoff[0].visit?.purpose === 'handoff' ? 'Shared handoff' : 'Remote handoff'),
      },
      { label: 'Furniture queue', stages: queueStages },
      crossing.row,
    ],
  };
}
