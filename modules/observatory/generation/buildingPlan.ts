import {
  planDepartments,
  type TeamDemand,
  type TeamRoom,
  type BuildingSize,
} from './departmentPlan';
import type { ObservatoryMap, ObservatoryRoom } from '../engine/world/layoutTypes';

export const arrangements = {
  auto: 'Varied floors',
  gallery: 'Central gallery',
  wings: 'Parallel wings',
  split: 'Offset halls',
} as const;
export type Arrangement = keyof typeof arrangements;

export type Brief = {
  desks: number;
  teams?: TeamDemand[];
  spare?: number;
  levels: number; // Zero lets the planner choose.
  arrangement: Arrangement;
};

export const maxLevels = 5;
export const maxDesks = 30;
export function buildingSize(brief: Brief, residents: number): BuildingSize {
  if (!Number.isInteger(brief.levels) || brief.levels < 0 || brief.levels > maxLevels)
    throw Error('Choose automatic sizing or 1 to ' + maxLevels + ' levels.');
  if (brief.teams)
    return planDepartments(brief.teams, brief.spare ?? 0, brief.levels, residents, maxLevels);
  const desks = Math.max(residents, brief.desks);
  const levels = brief.levels || Math.ceil(desks / 6);
  if (!Number.isInteger(brief.desks) || brief.desks < 1 || desks > maxDesks)
    throw Error('Choose 1 to ' + maxDesks + ' workstations. Each draft agent needs a desk.');
  if (desks > levels * 12)
    throw Error(
      'Choose at least ' + Math.ceil(desks / 12) + ' levels for ' + desks + ' workstations.'
    );
  return { desks, levels };
}

const ground = (n: number) => 'floor:office-floors-1:variant-' + String(n).padStart(2, '0');
const finish = (n: number) => 'wall:walls-1:variant-0' + n;
type Use = {
  name: string;
  kind: ObservatoryRoom['kind'];
  floorAssetId: string;
  wallAssetId: string;
  width: number;
  height: number;
  desks?: number;
  department?: TeamRoom['department'];
  recipe?: string;
};
function office(
  name: string,
  kind: Use['kind'],
  floor: number,
  wall: number,
  width: number,
  height: number
): Use {
  return { name, kind, floorAssetId: ground(floor), wallAssetId: finish(wall), width, height };
}
const reception = office('Reception', 'commons', 7, 3, 10, 10);
const meeting = office('Meeting room', 'workspace', 14, 1, 12, 11);
const pantry = office('Pantry', 'commons', 17, 4, 10, 10);
const lounge = office('Reading lounge', 'commons', 5, 3, 12, 10);
const lab = office('Runtime lab', 'runtime', 4, 2, 12, 11);
const archive = office('Records archive', 'workspace', 3, 4, 10, 9);
const director = office('Director’s office', 'workspace', 5, 1, 10, 10);
const operations = office('Operations', 'runtime', 11, 2, 12, 11);

function program(
  level: number,
  levels: number,
  desks: number,
  variant: number,
  programRooms?: TeamRoom[]
) {
  // Prefer a staffed front desk on the entry level. Spread shared services
  // between neighbouring floors so a short trip is useful to the residents.
  const banks =
    programRooms ??
    Array.from(
      { length: Math.ceil(desks / 6) },
      (_, j): TeamRoom => ({
        desks: Math.ceil((desks - j) / Math.ceil(desks / 6)),
        name: j ? 'Project studio' : 'Team workspace',
      })
    );
  const teams: Use[] = banks.map(({ name, department, desks: count }, j) => {
    const lab =
      department && ['Engineering', 'Quality Assurance', 'Operations'].includes(department);
    const studio = department && ['Creative', 'Marketing', 'Research'].includes(department);
    const suite = department && ['Leadership', 'Finance', 'People'].includes(department);
    return {
      ...office(
        name,
        lab ? 'runtime' : 'workspace',
        lab ? 4 : suite ? 5 : studio ? 14 : j ? 3 : 6,
        suite ? 1 : studio ? 3 : 2,
        count === 3 || count >= 5 ? 12 : 10,
        count > 3 ? 13 : 10
      ),
      desks: count,
      department,
    };
  });
  const groundFloor = !level;
  const title = ['Welcome & work', 'Collaboration', 'Operations', 'Project studios', 'Leadership'][
    level
  ];
  const facilities =
    levels === 1
      ? [reception, meeting, pantry, lab, lounge]
      : [
          [reception, pantry, meeting, lounge, archive],
          [meeting, lab, lounge, archive, director],
          [operations, pantry, archive, lab, meeting],
          [lounge, meeting, lab, pantry, archive],
          [director, pantry, meeting, lounge, archive],
        ][level];
  // Floors above the last team can be entirely shared facilities. They
  // still need complete pairs of rooms on opposite sides of each hall.
  const size =
    teams.length > 2 || (desks > 0 && (levels === 1 || desks > 6 || (level + variant) % 3 === 2))
      ? 6
      : 4;
  let rooms = facilities.slice(0, size - teams.length);
  if (programRooms) {
    // Preserve two shared destinations and a clear entrance on every level.
    const names = [...new Set(programRooms.flatMap((r) => (r.department ? [r.department] : [])))];
    const heading = names.length > 2 ? names[0] + ' & teams' : names.join(' & ');
    return {
      title: heading || 'Shared spaces',
      hall: ground(2),
      uses: groundFloor ? [rooms[0], ...teams, ...rooms.slice(1)] : [...teams, ...rooms],
    };
  }
  // A mostly empty storey still has four destinations and a clear landing.
  if (groundFloor && teams.length) rooms.splice(1, 0, teams[0]);
  else rooms = [...teams.slice(0, 1), ...rooms];
  if (teams.length > 1) rooms.splice(size / 2 + 1, 0, teams[1]);
  return { title, hall: ground(2), uses: rooms };
}

export function planLevel(
  brief: Brief,
  level: number,
  levels: number,
  total: number,
  variant: number,
  programRooms?: TeamRoom[]
) {
  const assigned =
    programRooms?.reduce((n, room) => n + room.desks, 0) ??
    Math.floor(total / levels) + Number(level < total % levels);
  const { title, hall, uses } = program(level, levels, assigned, variant, programRooms);
  const shape =
    brief.arrangement === 'auto'
      ? (['gallery', 'wings', 'split'] as const)[(level + variant) % 3]
      : brief.arrangement;
  const id = 'map:built-' + (level + 1);
  const rooms: ObservatoryRoom[] = [];
  const desks = new Map<string, number>();
  const floor: ObservatoryMap = {
    id,
    name: 'Level ' + (level + 1) + ' - ' + title,
    defaultFloorAssetId: hall,
    size: { width: 0, height: 0 },
    rooms,
    objects: [],
    agents: [],
  };
  const n = uses.length / 2;
  const seed = level + variant;
  const wide = seed % 2 ? 2 : 0;
  const slots = uses.map((use, j) => {
    const { name, kind, floorAssetId, wallAssetId } = use;
    const room: ObservatoryRoom = {
      id:
        'room:' +
        id +
        ':' +
        (use.department
          ? use.name.toLowerCase().replaceAll(' ', '-')
          : (use.recipe ?? 'space') + '-' + (j + 1)),
      name,
      kind,
      floorAssetId,
      wallAssetId,
      wallOpenings: [],
      wallDoors: [],
      bounds: {
        x: 0,
        y: 0,
        width: use.width + (j % 2 ? wide : 0),
        height: use.height + ((j + seed) % 2),
      },
    };
    if (use.desks) {
      desks.set(room.id, use.desks);
      room.runtime = {
        role: 'team-workspace',
        ...(use.department && { department: use.department }),
      };
    }
    rooms.push(room);
    return room;
  });
  function corridor(name: string, x: number, y: number, width: number, height: number) {
    const r: ObservatoryRoom = {
      id: 'room:' + id + ':hall-' + rooms.length,
      name,
      kind: 'commons',
      floorAssetId: hall,
      // Closed north edges obscure two floor rows. Provide the actual wall
      // texture for the stair hall and the end of a vertical passage.
      wallAssetId: finish(2),
      bounds: { x, y, width, height },
      wallOpenings: [],
    };
    rooms.push(r);
    return r;
  }
  const open = (r: ObservatoryRoom, x: number, y: number) => {
    if (!r.wallOpenings!.some((p) => p.x === x && p.y === y)) r.wallOpenings!.push({ x, y });
  };
  // Each two-tile door is owned by its room. The corridor opens the facing
  // edge as well, so the north wall face and both approach tiles clear.
  function horizontal(room: ObservatoryRoom, walk: ObservatoryRoom, above: boolean) {
    const b = room.bounds,
      c = walk.bounds;
    b.y = above ? c.y - b.height : c.y + c.height;
    const y = above ? c.y - 1 : b.y;
    for (let x = b.x + b.width / 2 - 1; x <= b.x + b.width / 2; x++) {
      open(room, x, y);
      room.wallDoors!.push({ x, y });
    }
  }
  function cut(room: ObservatoryRoom, side: 'east' | 'west' | 'both') {
    if (!desks.has(room.id)) room.recess = { side, width: 2, depth: 2 };
  }
  if (shape === 'wings') {
    const width = Math.max(...slots.slice(0, n).map((r) => r.bounds.width));
    let y = 0;
    const walk = corridor('Central passage', width, 0, 7, 0);
    walk.runtime = { role: 'stair-lobby' };
    for (let j = 0; j < n; j++) {
      const pair = [slots[j], slots[j + n]];
      const height = Math.max(...pair.map((r) => r.bounds.height));
      for (const [side, room] of pair.entries()) {
        const b = room.bounds;
        b.x = side ? width + 7 : width - b.width;
        b.y = y;
        b.height = height;
        if (j === n - 1 || (!side && j === 0)) cut(room, side ? 'east' : 'west');
        const x = side ? b.x : width - 1;
        for (let row = y + Math.floor(height / 2); row < y + Math.floor(height / 2) + 2; row++) {
          room.wallDoors!.push({ x, y: row });
          open(room, x, row);
          open(walk, x + (side ? -1 : 1), row);
        }
      }
      y += height;
    }
    walk.bounds.height = y;
  } else {
    // Split halls meet via a full-height stair lobby. The unequal branch
    // elevations leave a walkable bend even when both flights are occupied.
    const top = Math.max(...slots.slice(0, n).map((r) => r.bounds.height));
    const bands =
      shape === 'split'
        ? [
            [0, 1],
            [1, n],
          ]
        : [[0, n]];
    let x = 0;
    const rise = 3 + (seed % 2);
    for (const [branch, [start, end]] of bands.entries()) {
      if (branch) {
        const mid = corridor('Connecting hall', x, top, 8, 5 + rise);
        mid.runtime = { role: 'stair-lobby' };
        for (let y = top + 1; y < top + 4; y++) {
          open(mid, x, y);
          open(mid, x + 7, y + rise);
        }
        x += 8;
      }
      const y = top + (branch ? rise : 0);
      const walk = corridor(
        shape === 'split' ? (branch ? 'East corridor' : 'West corridor') : 'Central corridor',
        x,
        y,
        0,
        5
      );
      for (let j = start; j < end; j++) {
        const upper = slots[j],
          lower = slots[j + n];
        const width = Math.max(upper.bounds.width, lower.bounds.width);
        for (const room of [upper, lower]) {
          room.bounds.width = width;
          room.bounds.x = x;
          horizontal(room, walk, room === upper);
        }
        if (j === 0) cut(upper, 'west');
        if (j === n - 1 && desks.has(slots[0].id)) cut(upper, 'east');
        if (j === n - 1) cut(lower, 'both');
        if (n === 3 && j === 1) cut(lower, seed % 2 ? 'east' : 'west');
        x += width;
      }
      walk.bounds.width = x - walk.bounds.x;
      // A continuous floor under the openings keeps the gallery clear
      // across its full depth without creating a second row of door glyphs.
      for (let col = walk.bounds.x; col < x; col++) {
        open(walk, col, y);
        open(walk, col, y + 4);
      }
      if (shape === 'split')
        for (let row = y + 1; row < y + 4; row++) open(walk, branch ? walk.bounds.x : x - 1, row);
    }
  }
  floor.size = {
    width: Math.max(...rooms.map(({ bounds: b }) => b.x + b.width)),
    height: Math.max(...rooms.map(({ bounds: b }) => b.y + b.height)),
  };
  return { floor, desks, shape };
}
