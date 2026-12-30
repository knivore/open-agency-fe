import type { Resident } from './activity';
import { suitableRoom, type Department } from './departments';
import { executiveDeskId, stationKey, type Station } from './stations';

export type Home = Pick<Station, 'floor' | 'room' | 'desk'>;
export type Assignment = Resident & { home?: Home; pinned?: true; override?: Department };
export type Change = { id: string; department: Department | null; station: string | null };
export type Seating = { revision: string; assignments: Assignment[]; stations: Station[] };

type Room = {
  free: number;
  teams: Map<Department, Station[]>;
};

function scoreStation(
  station: Station,
  room: Room,
  department: Department,
  remaining: number,
  sameFloor: boolean,
  repair?: Home
) {
  const peers = room.teams.get(department);
  const mixed = room.teams.size > (peers ? 1 : 0);
  const fit = room.free >= remaining;
  const specialist = suitableRoom(department, station.label);
  const distance = peers?.reduce(
    (nearest, other) =>
      Math.min(
        nearest,
        Math.abs(station.position.x - other.position.x) +
          Math.abs(station.position.y - other.position.y)
      ),
    30
  );
  // Restore the same room after furniture edits. Otherwise prefer nearby
  // teammates, then the smallest suitable room that fits the rest of the team.
  return (
    (station.department === department ? 2500 : 0) +
    (repair?.floor === station.floor && repair.room === station.room ? 1000 : 0) +
    (distance !== undefined ? 360 - distance : 0) +
    (fit ? 160 - room.free : Math.min(room.free, 12) * 7) +
    (specialist ? 130 : 0) +
    (station.team ? 85 : 0) +
    (sameFloor ? 35 : 0) -
    (mixed ? 60 : 0) +
    (/common work|shared office/i.test(station.label) ? 20 : 0) -
    (!specialist && /reception|executive|director/i.test(station.label) ? 65 : 0)
  );
}

export function organize(
  residents: Resident[],
  stations: Station[],
  saved: Assignment[],
  change?: Change,
  preserveHomes = false
) {
  const previous = new Map(saved.map((a) => [a.id, a]));
  const available = new Map(stations.map((s) => [stationKey(s), s]));
  const staff = [...residents]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(({ id, department }): Assignment => {
      const override = change?.id === id ? change.department : previous.get(id)?.override;
      return override ? { id, department: override, override } : { id, department };
    });
  // Repeated room IDs on different levels are independent workplaces.
  const rooms = new Map<string, Room>();
  const byStation = new Map<Station, Room>();
  const floors = new Map<string, Set<Department>>();
  for (const station of available.values()) {
    const key = JSON.stringify([station.floor, station.room]);
    const room = rooms.get(key) ?? { free: 0, teams: new Map<Department, Station[]>() };
    room.free++;
    rooms.set(key, room);
    byStation.set(station, room);
    if (!floors.has(station.floor)) floors.set(station.floor, new Set());
  }
  function assign(person: Assignment, station: Station, pinned = false) {
    const { floor, desk } = station;
    person.home = { floor, room: station.room, desk };
    if (pinned) person.pinned = true;
    const room = byStation.get(station)!;
    room.free--;
    const peers = room.teams.get(person.department) ?? [];
    peers.push(station);
    room.teams.set(person.department, peers);
    floors.get(floor)!.add(person.department);
    available.delete(stationKey(station));
  }

  // Apply manual pins before reserving the main desk. A profile change can then
  // move an automatic occupant without invalidating a user's seating choices.
  for (const person of staff) {
    const old = previous.get(person.id);
    if (!old?.pinned || !old.home || change?.id === person.id) continue;
    const station = available.get(stationKey(old.home));
    if (station?.room === old.home.room) assign(person, station, true);
  }
  const mainId = residents.find((r) => r.main)?.id;
  const lead = staff.find((a) => a.id === mainId);
  const executive = available.get(
    stationKey({ floor: 'map:level-1', desk: executiveDeskId })
  );
  if (
    lead &&
    !lead.home &&
    !(change?.id === lead.id && change.station) &&
    executive?.room === 'room:level-1-executive' &&
    (!executive.department || executive.department === lead.department) &&
    change?.station !== stationKey(executive)
  ) {
    assign(lead, executive);
  }

  // A regenerated level can reuse an old object ID. Automatic homes may
  // carry over only if they still belong to the right department.
  const shared: [Assignment, Station][] = [];
  // Protect continuing staff before seating new hires. A role change only
  // releases an automatic seat. Renames and coordinate edits preserve IDs.
  for (const person of staff) {
    const old = previous.get(person.id);
    if (
      person.home ||
      change?.id === person.id ||
      !old?.home ||
      old.department !== person.department
    )
      continue;
    const station = available.get(stationKey(old.home));
    if (!station || station.room !== old.home.room) continue;
    if (
      station.department === person.department ||
      (preserveHomes && !station.department)
    )
      assign(person, station);
    else if (!station.department) shared.push([person, station]);
  }
  // A shared overflow desk stays permanent until a team desk actually
  // opens up. Preserve seniority even if a new hire sorts first by ID.
  const vacancies = new Map<Department, number>();
  for (const station of available.values()) {
    if (station.department && stationKey(station) !== change?.station)
      vacancies.set(station.department, (vacancies.get(station.department) ?? 0) + 1);
  }
  const returning = new Set<Assignment>();
  for (const [person, station] of shared) {
    const free = vacancies.get(person.department) ?? 0;
    if (!free) assign(person, station);
    else {
      vacancies.set(person.department, free - 1);
      returning.add(person);
    }
  }
  if (change?.station) {
    const station = available.get(change.station);
    const person = staff.find((a) => a.id === change.id);
    if (!station || !person) throw Error('Station unavailable');
    assign(person, station, true);
  }

  const pending = new Map<Department, Assignment[]>();
  for (const person of [...returning, ...staff.filter((a) => !returning.has(a))]) {
    if (person.home) continue;
    const group = pending.get(person.department) ?? [];
    group.push(person);
    pending.set(person.department, group);
  }
  // Allocate specialist rooms first, then fit whole departments in the
  // remaining rooms. Score the free capacity again after each placement.
  const priority = (d: Department) =>
    d === 'General' ? 0 : stations.some((s) => suitableRoom(d, s.label)) ? 2 : 1;
  for (const [department, group] of [...pending].sort(
    ([a, x], [b, y]) => priority(b) - priority(a) || y.length - x.length
  )) {
    for (const [i, person] of group.entries()) {
      let best: Station | undefined;
      let bestScore = -Infinity;
      const old = previous.get(person.id);
      const repair =
        change?.id !== person.id && old?.department === department ? old.home : undefined;
      for (const station of available.values()) {
        // Only an explicit pin can borrow another team's reserved capacity.
        if (station.department && station.department !== department) continue;
        const score = scoreStation(
          station,
          byStation.get(station)!,
          department,
          group.length - i,
          floors.get(station.floor)!.has(department),
          repair
        );
        if (score > bestScore) {
          bestScore = score;
          best = station;
        }
      }
      if (best) assign(person, best);
    }
  }
  return staff;
}
