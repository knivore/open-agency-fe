import type { Work } from './activity';
import { busy, hosting, type buildingRoutes, type Pulse, type Trip } from './floorTravel';
import type { placeRoster } from './placement';
import { breakSchedule } from './simulation';

type Roster = ReturnType<typeof placeRoster>;
const quietMs = 14000;
const restMs = 90000;

// One scheduler per live seating plan. Use the visible clock so background
// tabs never accumulate departures, and rotate both people and destinations.
export function createIdleVisits(
  { maps, ids }: Roster,
  routeTo: ReturnType<typeof buildingRoutes>
) {
  const floors = maps.filter((m) => m.stairs?.length);
  const destinations = floors.map((_, i) =>
    floors
      .map((_, j) => j)
      .filter((j) => j !== i)
      .sort((a, b) => Math.abs(a - i) - Math.abs(b - i))
  );
  const availableAt = new Map<string, number>();
  let next = 0,
    turn = 0,
    cursor = 0;
  return (work: Work[], clock: Pulse, trips: Trip[], connected: boolean): Trip | undefined => {
    if (!floors.length) return;
    const { elapsed, now } = clock;
    if (!connected || clock.reduced) {
      availableAt.clear();
      next = 0;
      return;
    }

    const engaged = new Set(trips.flatMap((t) => [t.route.id, hosting(t)]));
    const eligible = floors.map((floor) => {
      const schedule = breakSchedule(floor.agents.length, elapsed);
      const ready: string[] = [];
      for (const [i, agent] of floor.agents.entries()) {
        const id = ids.get(agent.id)!;
        if (engaged.has(id)) {
          availableAt.set(id, elapsed + restMs);
          continue;
        }
        const earliest = availableAt.get(id) ?? elapsed + quietMs;
        if (busy(id, work, now)) {
          availableAt.set(id, Math.max(earliest, elapsed + quietMs));
          continue;
        }
        availableAt.set(id, earliest);
        if (elapsed >= earliest && !schedule.active(i)) ready.push(id);
      }
      return ready;
    });
    if (elapsed < next) return;
    // Check the idle window every pulse, but back off after failed pathfinding
    // on custom floors with no accessible facilities.
    if (!eligible.some((ready) => ready.length)) return;
    next = elapsed + 5000;
    for (let i = 0; i < floors.length; i++) {
      const index = (turn + i) % floors.length;
      const candidates = eligible[index];
      if (!candidates.length) continue;
      // Rotate through near and distant facilities over successive breaks.
      const exits = destinations[index];
      // A resident's desk can close a narrow aisle. Try another origin
      // before abandoning this floor, with bounded work on large rosters.
      for (let k = 0; k < Math.min(candidates.length, 3); k++) {
        const id = candidates[(cursor + k) % candidates.length];
        for (let j = 0; j < exits.length; j++) {
          const target = exits[(Math.floor(turn / floors.length) + j) % exits.length];
          const destination = floors[target].id;
          const neighbours = eligible[target];
          const hosts = new Set(turn % 3 === 0 ? neighbours : []);
          const route = routeTo(id, destination, work, clock, trips, { turn, hosts });
          if (!route) continue;
          // Stagger ambient visits without serialising manual trips or handoffs.
          next = elapsed + [57000, 73000, 64000][turn % 3];
          turn++;
          cursor += k + 1;
          availableAt.set(id, elapsed + restMs);
          if (route.companion) availableAt.set(route.companion, elapsed + restMs);
          return { route, phase: 'leaving', since: elapsed };
        }
      }
    }
    cursor++;
  };
}
