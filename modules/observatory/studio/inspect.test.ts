import { expect, it } from 'vitest';
import { draft, assets } from './fixtures';
import { inspectBuilding } from './inspect';
import { repair } from './repair';
import { toggleObservatoryRoomWallCellKind } from '../engine/world/layoutEditing';

it('approaches both left-facing Reception cushions from the aisle without blocking the door', () => {
  const floor = inspectBuilding(draft(), assets).floors[0];
  const stops = floor.stops.filter((s) => s.object.id === 'object:level-1-reception-sofa');
  expect(stops).toHaveLength(2);
  for (const stop of stops) {
    expect(stop.slot).toMatchObject({ direction: 'left', action: 'sit', point: { x: 4 } });
    expect(stop.back.length).toBeGreaterThan(0);
  }
  expect(stops.map((s) => s.slot!.point.y).sort()).toEqual([6, 7]);
  expect(stops[0].slot!.cushionPx!.y).not.toBe(stops[1].slot!.cushionPx!.y);
});
it('identifies the changed doorway in the comparison without changing the original rooms', () => {
  const layout = draft(),
    map = layout.world.maps[0];
  const edit = toggleObservatoryRoomWallCellKind(
    layout,
    map.id,
    map.rooms[0].id,
    { x: 6, y: 6, wallSide: 'east' },
    'door'
  );
  const report = inspectBuilding(edit.layout, assets);
  const issue = report.floors[0].issues.find((i) => i.doorTarget)!;
  const fix = repair(report, 0, issue, assets)!;
  expect(fix.door?.entrance).toEqual({ x: 6, y: 5 });
  expect(fix.layout.world.maps[0].rooms[0].wallDoors).toContainEqual({ x: 6, y: 5 });
  expect(edit.layout.world.maps[0].rooms[0].wallDoors).toContainEqual({ x: 6, y: 6 });
});
it('rehearses guided repairs in sequence on the office without moving a workstation or agent', () => {
  const layout = draft();
  let report = inspectBuilding(layout, assets);
  for (let i = 0; i < report.floors.length; i++) {
    const issues = report.floors[i].issues.filter((v) => v.code === 'contact');
    for (const issue of issues) {
      const live = report.floors[i].issues.find(
        (v) => v.objectId === issue.objectId && v.message === issue.message
      );
      if (!live) continue;
      const result = repair(report, i, live, assets);
      if (result) report = result.after;
    }
    const floor = report.floors[i],
      original = layout.world.maps[i];
    expect(floor.map.agents).toEqual(original.agents);
    expect(floor.map.objects.filter((o) => o.runtime?.role === 'workstation')).toEqual(
      original.objects.filter((o) => o.runtime?.role === 'workstation')
    );
    // Moving these remaining wall pieces would hide a doorway or another piece.
    const remaining = floor.issues.filter((v) => v.code === 'contact');
    expect(remaining.map((v) => v.objectId)).toEqual(
      i === 0 ? ['object:level-1-lab-schematic'] : []
    );
    expect(issues.length - remaining.length).toBe(4);
    for (const issue of remaining)
      expect(floor.map.objects.find((o) => o.id === issue.objectId)).toEqual(
        original.objects.find((o) => o.id === issue.objectId)
      );
  }
}, 20000);

it('exercises seats, prop contacts, stairs and home routes without mutating the draft', () => {
  const layout = draft(),
    original = JSON.stringify(layout);
  const report = inspectBuilding(layout, assets);
  expect(report.floors).toHaveLength(2);
  // Check every workstation by ID, including layouts with a single executive desk.
  for (const floor of report.floors) {
    const desks = floor.map.objects.filter((o) => o.runtime?.role === 'workstation');
    const reachable = floor.stops.filter((s) => s.work && s.back.length);
    expect(reachable.map((s) => s.object.id).sort()).toEqual(desks.map((o) => o.id).sort());
  }
  expect(report.floors.flatMap((f) => f.flights).filter((s) => s.ok)).toHaveLength(2);
  expect(report.floors[0].stops.some((s) => s.slot?.seatId)).toBe(true);
  expect(JSON.stringify(layout)).toBe(original);
});
it('rebuilds a missing desk half and realigns a detached screen without moving a seat', () => {
  const layout = draft(),
    map = layout.world.maps[0];
  const finish = map.objects.find((o) => o.runtime?.role === 'surface-trim')!;
  map.objects = map.objects.filter((o) => o !== finish);
  const screen = map.objects.find((o) => o.id.endsWith('common-a-computer'))!;
  screen.render!.offsetPx!.y -= 96;
  const report = inspectBuilding(layout, assets);
  for (const code of ['trim', 'support']) {
    const issue = report.floors[0].issues.find((v) => v.code === code)!;
    expect(issue).toBeDefined();
    const result = repair(report, 0, issue, assets)!;
    expect(result).toBeDefined();
    expect(result.layout.world.maps[0].agents).toEqual(map.agents);
    expect(
      inspectBuilding(result.layout, assets).floors[0].issues.some(
        (v) => v.code === code && v.objectId === issue.objectId
      )
    ).toBe(false);
  }
  expect(map.objects).not.toContain(finish);
});
it('rejects a missing return path and compares newly lost contacts by floor', () => {
  const layout = draft(),
    first = layout.world.maps[0],
    second = structuredClone(first);
  second.id = 'map:second';
  layout.world.maps = [first, second];
  const report = inspectBuilding(layout, assets);
  const intact = report.floors[0].stops.find((s) => s.work)!;
  expect(intact.back.length).toBeGreaterThan(0);
  const chair = second.objects.find((o) => o.id === intact.slot!.seatId)!;
  chair.position = { x: 0, y: 0 };
  const blocked = inspectBuilding(layout, assets);
  expect(blocked.floors[0].stops.find((s) => s.id === intact.id)?.back.length).toBeGreaterThan(0);
  expect(blocked.floors[1].stops.find((s) => s.id === intact.id)?.back).toEqual([]);
});
it('can repair a chair on the wrong side while preserving its table and home', () => {
  const layout = draft(),
    map = layout.world.maps[0];
  const seat = map.objects.find((o) => o.runtime?.role === 'workstation-seat')!;
  seat.position = { x: 0, y: 0 };
  const report = inspectBuilding(layout, assets);
  const issue = report.floors[0].issues.find(
    (v) => v.objectId === seat.id && v.code === 'contact'
  )!;
  const fixed = repair(report, 0, issue, assets);
  expect(
    fixed?.after.floors[0].stops.find((v) => v.object.id === seat.id)?.back.length
  ).toBeGreaterThan(0);
  expect(fixed?.layout.world.maps[0].agents).toEqual(map.agents);
});
it('does not pass a blocked seat by borrowing the other side of its table', () => {
  const layout = draft(),
    floor = layout.world.maps[0];
  const seat = floor.objects.find((o) => o.runtime?.role === 'meeting-seat')!;
  seat.position = { x: 0, y: 0 };
  const check = inspectBuilding(layout, assets).floors[0];
  expect(check.stops.some((s) => s.object.id === seat.id && !s.back.length)).toBe(true);
  expect(check.issues.some((v) => v.objectId === seat.id)).toBe(true);
});
