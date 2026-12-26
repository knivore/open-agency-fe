import { assetActions } from '../engine/assets/furnitureInteractions';
import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import type { ObservatoryObject, ObservatoryRoom } from '../engine/world/layoutTypes';
import type { AssetIndex } from '../engine/world/setupCapture';

// A named room is more specific than the three broad kinds used by the simulation.
function profile(room: ObservatoryRoom) {
  // A team keeps its equipment even if someone renames its room.
  if (room.runtime?.role === 'team-workspace') {
    switch (room.runtime.department) {
      case 'Engineering':
      case 'Operations':
        return { groups: ['Technology', 'Storage'], needs: ['server', 'repair', 'print', 'files'] };
      case 'Quality Assurance':
        return {
          groups: ['Technology', 'Meetings', 'Storage'],
          needs: ['repair', 'meeting', 'presentation', 'files'],
        };
      case 'Leadership':
      case 'People':
        return { groups: ['Meetings', 'Storage', 'Lounge'], needs: ['meeting', 'files', 'sofa'] };
      case 'Creative':
      case 'Marketing':
        return {
          groups: ['Meetings', 'Lounge', 'Storage'],
          needs: ['presentation', 'meeting', 'reference', 'print'],
        };
      case 'Research':
        return { groups: ['Lounge', 'Storage'], needs: ['reference', 'files', 'print', 'sofa'] };
      case 'Support':
      case 'Healthcare':
        return {
          groups: ['Welcome', 'Lounge', 'Storage'],
          needs: ['sofa', 'reference', 'files', 'print'],
        };
      case 'Finance':
        return { groups: ['Storage'], needs: ['files', 'print'] };
    }
  }
  const name = room.name;
  if (/pantry|kitchen|caf[eé]|break room/i.test(name))
    return { groups: ['Pantry', 'Lounge'], needs: ['kitchen', 'dining', 'drinks', 'sofa'] };
  if (/reception|welcome|lobby/i.test(name))
    return { groups: ['Welcome', 'Lounge'], needs: ['desk', 'sofa', 'sign-in', 'reference'] };
  if (/meeting|conference|planning|boardroom|seminar/i.test(name))
    return {
      groups: ['Meetings', 'Pantry', 'Lounge'],
      needs: ['meeting', 'presentation', 'drinks', 'sofa', 'reference'],
    };
  if (/executive|director/i.test(name))
    return {
      groups: ['Workstations', 'Meetings', 'Storage'],
      needs: ['desk', 'meeting', 'files', 'print'],
    };
  if (/war room|operations|command/i.test(name))
    return {
      groups: ['Technology', 'Meetings', 'Storage'],
      needs: ['desk', 'server', 'meeting', 'presentation', 'files'],
    };
  if (/storage|archive|filing/i.test(name))
    return { groups: ['Storage', 'Lounge'], needs: ['files', 'print', 'reference'] };
  if (/library|reading/i.test(name))
    return { groups: ['Lounge', 'Pantry'], needs: ['reference', 'sofa', 'drinks'] };
  if (/lab|server|audit|runtime/i.test(name) || room.kind === 'runtime')
    return {
      groups: ['Technology', 'Storage'],
      needs: ['server', 'desk', 'repair', 'print', 'files'],
    };
  if (/lounge|commons|waiting/i.test(name) || room.kind === 'commons')
    return {
      groups: ['Lounge', 'Pantry', 'Meetings'],
      needs: ['sofa', 'reference', 'drinks', 'dining'],
    };
  return {
    groups: ['Workstations', 'Storage', 'Meetings'],
    needs: ['desk', 'print', 'files', 'meeting'],
  };
}

export function roomGroups(room: ObservatoryRoom) {
  return profile(room).groups;
}

const primaryFunctions = [
  'desk',
  'meeting',
  'dining',
  'sign-in',
  'server',
  'kitchen',
  'sofa',
  'repair',
  'print',
  'files',
  'presentation',
  'reference',
  'drinks',
];
const roles: Record<string, string> = {
  workstation: 'desk',
  'visitor-desk': 'sign-in',
  'planning-surface': 'meeting',
  'meeting-seat': 'meeting',
  'project-board': 'presentation',
  lectern: 'presentation',
  presentation: 'presentation',
  'break-table': 'dining',
  'pantry-counter': 'kitchen',
  'pantry-fridge': 'kitchen',
  'tea-service': 'drinks',
  refreshments: 'drinks',
  sofa: 'sofa',
  reference: 'reference',
  filing: 'files',
  'print-bench': 'print',
  'repair-bench': 'repair',
  'server-rack': 'server',
};
const actions: Record<string, string> = {
  coffee: 'kitchen',
  fridge: 'kitchen',
  water: 'drinks',
  relax: 'sofa',
  browse: 'reference',
  files: 'files',
  print: 'print',
  server: 'server',
  work: 'desk',
};

// Use the same signals for hand-placed pieces, saved groups and catalog setups.
// A mug on an office desk is not a dedicated drinks station.
export function functionsOf(objects: ObservatoryObject[], assets: AssetIndex) {
  const result = new Set<string>();
  for (const o of objects) {
    const role = o.runtime?.role;
    if (role && roles[role]) result.add(roles[role]);
    const asset = assets.get(o.assetId);
    if (asset)
      for (const a of assetActions(asset, role)) if (actions[a.id]) result.add(actions[a.id]);
  }
  return result;
}

/** Keep large pieces visually related. Vary the small accessories before
 * introducing a second desk finish or repeating a complete station. */
function composition(parts: ObservatoryObject[], existing: ObservatoryObject[]) {
  const bases = new Set([
    'workstation',
    'sofa',
    'planning-surface',
    'reference',
    'pantry-counter',
    'break-table',
  ]);
  const main = parts.find((o) => bases.has(o.runtime?.role ?? ''));
  if (!main) return 0;
  const row = existing.filter((o) => o.runtime?.role === main.runtime?.role);
  if (!row.length) return 0;
  const matching = row.filter((o) => o.assetId === main.assetId).length;
  const extras = parts.filter((p) => p !== main && !/seat|trim/.test(p.runtime?.role ?? ''));
  const repeated = extras.filter((p) => existing.some((o) => o.assetId === p.assetId)).length;
  return (
    (matching ? (-2 * matching) / row.length : 0) + (extras.length ? repeated / extras.length : 0)
  );
}

// A partial catalog or imported setup must never produce a desk without
// its surface, a missing sprite, or a seat pointing outside the assembly.
export function completeSetup(setup: FurnitureSetup, assets: AssetIndex) {
  const ids = new Set(setup.parts.map((p) => p.id));
  return (
    ids.size === setup.parts.length &&
    setup.parts.length > 0 &&
    setup.parts.every(
      (p) =>
        assets.has(p.assetId) && (!p.runtime?.targetObjectId || ids.has(p.runtime.targetObjectId))
    )
  );
}

export function furnishingOrder(
  room: ObservatoryRoom,
  existing: ObservatoryObject[],
  agents: number,
  setups: FurnitureSetup[],
  assets: AssetIndex,
  style: string,
  variant: number,
  nearby?: ReadonlyMap<string, number>
) {
  const { needs, groups } = profile(room);
  const area = room.bounds.width * room.bounds.height;
  const desks = existing.filter((o) => o.runtime?.role === 'workstation').length;
  const capacity =
    groups[0] === 'Workstations' && !/executive|director/i.test(room.name)
      ? Math.max(agents, Math.min(3, Math.floor(area / 42)), 1)
      : 1;
  const covered = functionsOf(existing, assets);
  if (desks && desks < capacity) covered.delete('desk');
  const candidates = setups.filter(
    (s) => (style ? s.group === style : groups.includes(s.group)) && completeSetup(s, assets)
  );
  const targetSeats = /small/i.test(room.name) || area < 85 ? 2 : area >= 140 ? 6 : 4;
  const ordered = candidates.flatMap((setup, index) => {
    const features = functionsOf(setup.parts, assets);
    // A printer often sits on a filing cabinet. Its function still matters
    // when the room already has a cabinet elsewhere.
    const primary = primaryFunctions.find((n) => features.has(n));
    const custom = style && !groupsOfOffice.has(style);
    if (custom || !primary) {
      if (
        !style ||
        setup.parts
          .filter((p) => !p.runtime?.targetObjectId)
          .every((p) => existing.some((o) => o.assetId === p.assetId && !o.runtime?.targetObjectId))
      )
        return [];

      return [
        {
          setup,
          score: (index + candidates.length - (variant % candidates.length)) % candidates.length,
        },
      ];
    }
    const priorities = style ? [...new Set([...needs, ...features])] : needs;
    const missing = priorities.filter((n) => features.has(n) && !covered.has(n));
    if (!priorities.includes(primary) || !missing.length || covered.has(primary)) return [];
    if (features.has('print') && covered.has('print')) return [];
    // Preserve the purpose of this room. For secondary facilities prefer
    // a missing local service over duplicating one already on this floor.
    const priority = priorities.indexOf(primary);
    const distance = nearby?.get(primary);
    const local =
      !nearby || priority === 0 || !covered.has(needs[0])
        ? 0
        : distance === 0
          ? 300
          : distance === 1
            ? 90
            : 0;
    const seats = setup.parts.filter((p) => p.runtime?.role === 'meeting-seat').length;
    const fit = seats ? Math.abs(seats - targetSeats) * 4 : 0;
    const specialty =
      setup.id === 'combination:full-kitchenette' ||
      (/executive|director/i.test(room.name) && setup.id.startsWith('combination:executive-'));
    const preference = groups.indexOf(setup.group) * 3 - (specialty ? 2 : 0);
    // Rotate equivalent desks or sofas without sacrificing a higher-priority need.
    const peers = candidates.filter((s) => s.group === setup.group);
    const tie =
      ((peers.indexOf(setup) + peers.length - (variant % peers.length)) % peers.length) /
      peers.length;
    return [
      {
        setup,
        score:
          priority * 100 +
          local +
          fit +
          preference -
          missing.length * 2 +
          composition(setup.parts, existing) +
          tie,
      },
    ];
  });
  return ordered.sort((a, b) => a.score - b.score).map((c) => c.setup);
}
const groupsOfOffice = new Set([
  'Workstations',
  'Storage',
  'Lounge',
  'Welcome',
  'Meetings',
  'Technology',
  'Pantry',
]);
