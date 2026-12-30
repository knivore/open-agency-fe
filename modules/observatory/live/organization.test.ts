import { describe, it, expect } from 'vitest';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { resolveObservatoryGridPath } from '../engine/rendering/agentBehaviorTargets';
import bundled from '../layouts/publishedLayout.json';
import { officeActivity, type Resident, type Work } from './activity';
import { buildingRoutes, floorStates } from './floorTravel';
import { createFloorSimulation } from './simulation';
import { placeRoster } from './placement';
import { organize } from './organization';
import { stationKey, workstations } from './stations';
import { departmentFor } from './departments';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const layout = validateObservatoryLayout(bundled).layout!;
const stations = workstations(layout, assets);
const people = [
  { id: 'a', name: 'Ada', role: 'Software engineer' },
  { id: 'b', name: 'Bo', role: 'Backend developer' },
  { id: 'c', name: 'Casey', description: 'Manages incident response and deployments' },
  { id: 'd', name: 'Drew', metadata: { responsibilities: ['monitoring', 'maintenance'] } },
  { id: 'e', name: 'Ellis', role: 'Receptionist' },
  { id: 'f', name: 'Fin', role: 'Executive director' },
];
const staff = officeActivity(people, [], [], [], new Map()).residents;
const initial = organize(staff, stations, []);
const assigned = (id: string) => initial.find((a) => a.id === id)!;
const room = (id: string) => stations.find((s) => s.desk === assigned(id).home?.desk)?.label;
describe('department seating', () => {
  it('reserves team rooms independently of labels and honors explicit pins', () => {
    const [shared, tech, design] = stations
      .slice(0, 3)
      .map((s, i) => ({ ...s, room: 'room' + i, label: 'Renamed' }));
    const offices = [
      shared,
      { ...tech, department: 'Engineering' as const },
      { ...design, department: 'Creative' as const },
    ];
    const engineer = staff[0];
    const other: Resident = { id: 'other', department: 'Marketing' };
    const previous = organize([engineer], [shared], []);
    const next = organize([engineer, other], offices, previous);
    expect(next[0].home?.desk).toBe(tech.desk);
    expect(next[1].home?.desk).toBe(shared.desk);
    const changed = organize([{ ...engineer, department: 'Creative' }, other], offices, next);
    expect(changed[0].home?.desk).toBe(design.desk);
    const pinned = organize([engineer, other], offices, next, {
      id: other.id,
      department: null,
      station: stationKey(design),
    });
    expect(pinned[1].home?.desk).toBe(design.desk);
    expect(organize([engineer, other], offices, pinned)).toEqual(pinned);
  });
  it('keeps the incumbent at a shared desk after expansion adds a team vacancy', () => {
    const [shared, second] = stations;
    const existing = [{ id: 'z', department: 'Engineering' as const }];
    const saved = organize(existing, [shared], []);
    const result = organize(
      [{ ...existing[0], id: 'a' }, ...existing],
      [shared, { ...second, department: 'Engineering' }],
      saved,
      undefined,
      true
    );
    expect(result[1].home).toEqual(saved[0].home);
    expect(result[0].home?.desk).toBe(second.desk);
  });
  it('keeps shared overflow stable and gives returning staff first choice of free team desks', () => {
    const [first, second, shared] = stations;
    const team = { ...first, department: 'Engineering' as const };
    const staff = ['b', 'c'].map((id) => ({ id, department: 'Engineering' as const }));
    const seated = organize(staff, [team, shared], []);
    expect(seated[1].home?.desk).toBe(shared.desk);
    const hire = { id: 'a', department: 'Engineering' as const };
    const next = organize([hire, ...staff], [team, shared], seated);
    expect(next[0].home).toBeUndefined();
    expect(next[2].home).toEqual(seated[1].home);
    const expanded = organize(
      [hire, ...staff],
      [team, { ...second, department: 'Engineering' }, shared],
      next
    );
    expect(expanded[2].home?.desk).toBe(second.desk);
    expect(expanded[0].home?.desk).toBe(shared.desk);
  });
  it('uses declared teams and roles before job duties and excludes temporary workers', () => {
    expect(
      departmentFor({
        name: 'Casey',
        role: 'Designer',
        description: 'Build software',
        metadata: { department: 'Operations' },
      })
    ).toBe('Operations');
    expect(departmentFor({ name: 'Ada', role: 'Engineer', objective: 'Manage sales' })).toBe(
      'Engineering'
    );
    expect(departmentFor({ name: 'Bo', objective: 'Research industry trends' })).toBe('Research');
    expect(departmentFor({ name: 'Fin', role: 'AI assistant' })).toBe('General');
    const office = officeActivity(
      [],
      [],
      [{ id: 'run', status: 'running' }],
      [],
      new Map([['run', { agentId: 'guest', sequence: 1 }]]),
      { agent_id: 'main', name: 'Lead' }
    );
    expect(office.residents).toEqual([{ id: 'main', department: 'Leadership', main: true }]);
    expect(office.people.map((p) => p.id)).toContain('guest');
  });
  it('gives the active main agent the executive desk without displacing manual pins', () => {
    const team = officeActivity(people, [], [], [], new Map(), {
      agent_id: 'e',
      name: 'Ellis',
      enabled: true,
    }).residents;
    const next = organize(team, stations, initial, undefined, true);
    const lead = next.find((a) => a.id === 'e')!;
    expect(lead.home?.desk).toBe('object:level-1-executive-primary-desk');
    expect(next.filter((a) => a.home?.desk === lead.home?.desk)).toHaveLength(1);
    expect(organize(team, stations, next)).toEqual(next);
    for (const id of ['e', 'f']) {
      const pinned = initial.map((a) => (a.id === id ? { ...a, pinned: true as const } : a));
      const kept = organize(team, stations, pinned).find((a) => a.id === id);
      expect(kept?.home).toEqual(assigned(id).home);
      expect(kept?.pinned).toBe(true);
    }
  });
  it('seats service agents by responsibility even when their names are opaque', () => {
    const profiles = [
      ['Software Engineer', 'Engineering'],
      ['Memory Embedding Worker', 'Engineering'],
      ['Evaluation Judge', 'Quality Assurance'],
      ['Integration Harness Trial', 'Quality Assurance'],
      ['Live camera and voice', 'Support'],
      ['Voice companion', 'Support'],
      ['Public source verification', 'Research'],
      ['Conversational orchestrator', 'Leadership'],
    ] as const;
    const agents = profiles.map(([role], i) => ({ id: String(i), name: 'Agent ' + i, role }));
    const residents = officeActivity(agents, [], [], [], new Map()).residents;
    expect(residents.map((r) => r.department)).toEqual(profiles.map(([, d]) => d));
    const homes = organize(residents, stations, []).map((a) => a.home);
    expect(new Set(homes.map((h) => h?.desk)).size).toBe(agents.length);
    for (const i of [0, 2, 4]) expect(homes[i]?.room).toBe(homes[i + 1]?.room);
    expect(departmentFor({ name: 'Worker', metadata: { agent_kind: 'embedding' } })).toBe(
      'Engineering'
    );
    expect(departmentFor({ name: 'Worker', metadata: { runtime_role: 'eval_judge' } })).toBe(
      'Quality Assurance'
    );
    expect(
      departmentFor({
        name: 'Worker',
        metadata: { agent_kind: 'evaluation', department: 'Research' },
      })
    ).toBe('Research');
  });
  it('reserves a pinned desk during reviews and returns to its exact chair after stair trips', () => {
    const destination = stations.find((s) => s.label === 'Executive Work Room')!;
    const assignments = organize(staff, stations, [], {
      id: 'f',
      station: stationKey(destination),
      department: null,
    });
    const plan = placeRoster(layout, people, assets, { assignments, stations });
    const tile = layout.world.grid.tileSize;
    const routeTo = buildingRoutes(plan, assets, tile);
    const clock = { elapsed: 0, now: 1000, reduced: false };
    const approval: Work = {
      agentId: 'f',
      key: 'review:1',
      title: 'Review',
      status: 'waiting',
      approval: true,
    };
    for (const map of plan.maps) {
      const target = plan.maps.find((m) => m !== map)!;
      const simulate = createFloorSimulation(map, plan.ids, assets, tile);
      const states = floorStates(map, simulate, [approval], clock, []);
      for (const agent of map.agents) {
        const id = plan.ids.get(agent.id)!;
        const saved = assignments.find((a) => a.id === id)!.home!;
        if (id === 'f') {
          expect(routeTo(id, target.id, [approval], clock)).toBeUndefined();
          expect(states.find((s) => s.agentId === agent.id)?.visit?.purpose).toBe('review');
        }
        const route = routeTo(id, target.id, [], clock)!;
        expect(route.paths.home.at(-1)).toEqual(agent.position);
        // An idle break can coincide with the last leg. Keep the home chair
        // reserved until the traveller actually arrives.
        const returning = floorStates(map, simulate, [], { ...clock, elapsed: 12000 }, [
          { route, phase: 'home', since: 12000 },
        ]).find((s) => s.agentId === agent.id);
        expect(returning).toMatchObject({
          targetPoint: agent.position,
          targetObjectId: saved.desk,
          visit: { purpose: 'desk' },
        });
        const chair = map.objects.find((o) => o.id === returning?.visit?.interaction?.seatId);
        expect(chair?.runtime?.targetObjectId).toBe(saved.desk);
      }
    }
  });
  it('matches specialist rooms and seats related roles together independent of input order', () => {
    expect(stations).toHaveLength(19);
    expect(room('a')).toBe('Runtime Lab');
    expect(room('b')).toBe(room('a'));
    expect(room('c')).toBe('Runtime War Room');
    expect(room('d')).toBe(room('c'));
    expect(room('e')).toBe('Reception');
    expect(room('f')).toBe('Executive Work Room');
    expect(organize(staff.toReversed(), stations, [])).toEqual(initial);
    const group = organize([...staff, { id: 'g', department: 'Engineering' }], stations, []);
    expect(
      new Set(group.filter((a) => a.department === 'Engineering').map((a) => a.home?.room)).size
    ).toBe(1);
  });
  it('keeps incumbents, repairs only missing desks and releases vacated seats', () => {
    const added = organize([{ id: '0', department: 'Engineering' }, ...staff], stations, initial);
    expect(added.slice(1)).toEqual(initial);
    const missing = stations.filter((s) => s.desk !== assigned('b').home?.desk);
    const repaired = organize(staff, missing, initial);
    expect(repaired[1].home?.desk).not.toBe(assigned('b').home?.desk);
    expect(repaired.filter((a) => a.id !== 'b')).toEqual(initial.filter((a) => a.id !== 'b'));
    const replaced = organize(
      [{ id: '0', department: 'Engineering' }, ...staff.slice(1)],
      stations,
      initial
    );
    expect(replaced[0].home).toEqual(assigned('a').home);
  });
  it('preserves explicit choices, respects role changes and rejects occupied desks', () => {
    const pin = stations.find((s) => s.label === 'Small Meeting B')!;
    const change = { id: 'a', station: stationKey(pin), department: null };
    const edited = organize(staff, stations, initial, change);
    const roster: Resident[] = [{ id: 'a', department: 'Operations' }, ...staff.slice(1)];
    expect(organize(roster, stations, edited)[0]).toMatchObject({
      pinned: true,
      department: 'Operations',
      home: { desk: pin.desk },
    });
    expect(organize(roster, stations, initial)[0].home?.room).toBe(assigned('c').home?.room);
    expect(() => organize(staff, stations, edited, { ...change, id: 'b' })).toThrow();
    const reset = organize(roster, stations, edited, {
      ...change,
      station: null,
      department: 'Engineering',
    });
    expect(reset[0]).toMatchObject({ override: 'Engineering', home: assigned('a').home });
    expect(reset[0].pinned).toBeUndefined();
  });
  it('keeps single-floor aisles clear when every staff chair is taken', () => {
    const single = { ...layout, world: { ...layout.world, maps: [layout.world.maps[0]] } };
    const desks = workstations(single, assets);
    const residents: Resident[] = Array.from({ length: desks.length + 5 }, (_, i) => ({
      id: 'a-' + i,
      department: 'General',
    }));
    const plan = placeRoster(
      single,
      residents.map(({ id }) => ({ id, name: id })),
      assets,
      {
        assignments: organize(residents, desks, []),
        stations: desks,
      }
    );
    const map = plan.maps[0];
    expect(map.agents).toHaveLength(residents.length);
    const [anchor, ...others] = map.agents;
    for (const a of others) {
      const occupied = others.filter((b) => b !== a).map((b) => b.position);
      expect(
        resolveObservatoryGridPath(
          map,
          a.position,
          anchor.position,
          assets,
          occupied,
          layout.world.grid.tileSize
        ).at(-1)
      ).toEqual(anchor.position);
    }
  });

  it('protects permanent workstations from visitors and keeps the stairs reachable at capacity', () => {
    const residents: Resident[] = Array.from({ length: stations.length + 2 }, (_, i) => ({
      id: 'user-' + i,
      department: 'General',
    }));
    const assignments = organize(residents, stations, []);
    expect(assignments.filter((a) => !a.home)).toHaveLength(2);
    const roster = [
      { id: 'guest', name: 'Guest' },
      ...residents.map(({ id }) => ({ id, name: id })),
    ];
    const plan = placeRoster(layout, roster, assets, { assignments, stations });
    expect(plan.seats.size).toBe(roster.length);
    expect(plan.seats.get('guest')?.agent.runtime?.targetObjectId).toBeUndefined();
    for (const map of plan.maps) {
      expect(new Set(map.agents.map((a) => JSON.stringify(a.position))).size).toBe(
        map.agents.length
      );
      for (const a of map.agents) {
        const id = plan.ids.get(a.id);
        expect(a.runtime?.targetObjectId).toBe(assignments.find((r) => r.id === id)?.home?.desk);
        const others = map.agents.filter((b) => b !== a).map((b) => b.position);
        for (const stair of map.stairs!) {
          expect(
            resolveObservatoryGridPath(
              map,
              a.position,
              stair.entry,
              assets,
              others,
              layout.world.grid.tileSize
            ).at(-1)
          ).toEqual(stair.entry);
        }
      }
    }
  });
});
