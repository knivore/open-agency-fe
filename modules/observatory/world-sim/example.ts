import {
  generate,
  createSchedule,
  dailyChoice,
  reserve,
  sharedStay,
  visitFrame,
  outdoorMs,
  type Stop,
} from './index';

// This example is the entire host. Replace these local IDs and clock with game events.
export function simulateLunch() {
  const ids = ['north', 'south'];
  const world = generate(
    ids.map((id) => ({ id, desks: 4 })),
    'court'
  );
  const schedule = createSchedule();
  schedule(0, ids, true);
  const ready = schedule(30000, ids, true, () => true, 2);
  if (ready.length !== 2) throw Error('The party is not ready');
  const kind = dailyChoice(ready[0], 12, 'clear', 'social', 0)[0];
  const table = world.items.find((i) => i.kind === kind)!;
  const stops: Stop[] = [];
  for (const id of ready) {
    const stop = reserve(world, id, table, stops);
    if (!stop) throw Error('No space for the entire party');
    stops.push(stop);
  }
  const departures = [0, 2000];
  stops[0].stay = sharedStay(departures[0], departures, 2000);
  const frame = (ms: number) => stops.map((s, i) => visitFrame(s, ms - departures[i]));
  const together = frame(outdoorMs + 2000);
  const home = frame(2 * outdoorMs + stops[0].stay);
  if (!together.every((f) => f.atStop) || !home.every((f) => f.complete))
    throw Error('Incomplete trip');
  return { kind, together, home };
}
