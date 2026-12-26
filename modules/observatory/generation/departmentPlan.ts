import { departments, type Department } from '../live/departments';
import type { Resident } from '../live/activity';

export type TeamDemand = { department: Department; count: number };
export type TeamRoom = { department?: Department; name: string; desks: number };
export type BuildingSize = { desks: number; levels: number; programs?: TeamRoom[][] };

export function teamDemand(residents: Resident[], overrides: Resident[]): TeamDemand[] {
  const saved = new Map(overrides.map((a) => [a.id, a.department]));
  const counts = new Map<Department, number>();
  for (const person of residents) {
    const team = saved.get(person.id) ?? person.department;
    counts.set(team, (counts.get(team) ?? 0) + 1);
  }
  return departments.flatMap((department) => {
    const count = counts.get(department);
    return count ? [{ department, count }] : [];
  });
}

// Place public-facing teams near the entrance, related disciplines together,
// and quieter offices upstairs. Capacity takes priority over these preferences.
const neighbors: Department[][] = [
  ['Support', 'Healthcare', 'Operations'],
  ['Creative', 'Marketing'],
  ['Engineering', 'Quality Assurance', 'Research'],
  ['People', 'Finance', 'Leadership'],
];
function cluster(room: TeamRoom) {
  return neighbors.findIndex((group) => room.department && group.includes(room.department));
}

function pack(rooms: TeamRoom[], levels: number, allowSplit = false) {
  const floors = Array.from({ length: levels }, () => ({ rooms: [] as TeamRoom[], load: 0 }));
  const failed = new Set<string>();
  function place(index: number, remaining = rooms[index]?.desks): boolean {
    if (index === rooms.length) return true;
    // Only remaining room and desk capacity affect feasibility. Memoizing
    // equivalent floors bounds the search when a manual plan is too tight.
    const capacity = floors
      .map((f) => f.rooms.length + '/' + f.load)
      .sort()
      .join(',');
    const state = index + ':' + remaining + ':' + capacity;
    if (failed.has(state)) return false;
    const room = rooms[index];
    const group = cluster(room);
    const ranked = floors
      .map((floor, i) => {
        const same = floor.rooms.some(
          (other) => room.department && other.department === room.department
        );
        const related = group !== -1 && floor.rooms.some((other) => cluster(other) === group);
        const location = group === 0 ? -i : group === 3 ? i : 0;
        return {
          floor,
          score:
            (same ? 50 : 0) + (related ? 8 : 0) + location * 6 - floor.load - floor.rooms.length,
        };
      })
      .sort((a, b) => b.score - a.score);
    for (const { floor } of ranked) {
      if (floor.rooms.length >= 4 || floor.load === 12) continue;
      const desks = Math.min(remaining, 12 - floor.load);
      if (desks < remaining && !allowSplit) continue;
      floor.rooms.push({ ...room, desks });
      floor.load += desks;
      if (desks === remaining ? place(index + 1) : place(index, remaining - desks)) return true;
      floor.load -= desks;
      floor.rooms.pop();
    }
    failed.add(state);
    return false;
  }
  if (!place(0)) return;
  // Splitting at a landing can change a team's room count. Number the
  // finished rooms in floor order so the directory has unambiguous names.
  const all = floors.flatMap((f) => f.rooms);
  for (const name of new Set(all.map((r) => r.name))) {
    const team = all.filter((r) => r.name === name);
    if (team.length > 1)
      team.forEach((r, i) => {
        r.name = name + ' ' + (i + 1);
      });
  }
  return floors.map((f) => f.rooms);
}

export function planDepartments(
  teams: TeamDemand[],
  spare: number,
  requested: number,
  residents: number,
  maxLevels: number,
  compact = false
): BuildingSize {
  if (!teams.length)
    throw Error('No active agents found. Choose manual sizing to plan an empty office.');
  if (!Number.isInteger(spare) || spare < 0 || spare > 2)
    throw Error('Choose 0 to 2 spare desks per department.');
  const counts = new Map<Department, number>();
  let desks = 0;
  for (const { department, count } of teams) {
    if (
      !departments.includes(department) ||
      counts.has(department) ||
      !Number.isSafeInteger(count) ||
      count < 1
    )
      throw Error('Check the department roster.');
    counts.set(department, count + spare);
    desks += count + spare;
  }
  const total = Math.max(desks, residents);
  if (total > maxLevels * 12)
    throw Error(
      'This plan needs ' +
        total +
        ' desks. Up to ' +
        maxLevels * 12 +
        ' fit across ' +
        maxLevels +
        ' levels.'
    );
  const rooms: TeamRoom[] = [];
  function addRooms(name: string, count: number, department?: Department) {
    // Balance a large team across its own rooms, e.g. 7 becomes 4 + 3.
    const size = Math.ceil(count / 6);
    for (let j = 0; j < size; j++) {
      rooms.push({
        department,
        name,
        desks: Math.ceil((count - j) / size),
      });
    }
  }
  for (const department of departments) {
    const count = counts.get(department);
    if (count) addRooms(department, count, department);
  }
  // Authored characters substitute for the live roster in the builder.
  // Only the difference needs extra capacity, outside dedicated rooms.
  addRooms('Flex workspace', total - desks);
  rooms.sort((a, b) => b.desks - a.desks || cluster(a) - cluster(b));
  const minimum = Math.max(Math.ceil(total / 12), Math.ceil(rooms.length / 4));
  const preferred = Math.min(
    maxLevels,
    Math.max(Math.ceil(total / 6), Math.ceil(rooms.length / 3))
  );
  for (let levels = requested || (compact ? minimum : preferred); levels <= maxLevels; levels++) {
    if (levels < minimum) continue;
    // Twelve five-person departments fit in five floors only if some
    // teams can take two smaller rooms on different levels.
    const programs = pack(rooms, levels) ?? pack(rooms, levels, true);
    if (!programs) continue;
    if (requested && requested !== levels)
      throw Error('Choose at least ' + levels + ' levels to fit all department rooms and desks.');
    return { programs, levels, desks: total };
  }
  throw Error(
    'These department rooms cannot fit across ' +
      maxLevels +
      ' levels. Reduce spare desks or choose manual sizing.'
  );
}
