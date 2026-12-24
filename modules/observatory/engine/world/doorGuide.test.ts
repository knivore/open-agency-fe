import { describe, expect, it } from 'vitest';
import published from '../../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../assets/moduleFullAssetRegistry';
import { resolveObservatoryGridPath } from '../rendering/agentBehaviorTargets';
import {
  applyDoorwayPlan,
  placeObservatoryRoomTemplate,
  toggleObservatoryRoomWallCellKind,
} from './layoutEditing';
import { inspectObservatoryMap } from './layoutInspection';
import type {
  ObservatoryLayoutDocument,
  ObservatoryRoom,
  ObservatoryRoomWallSide,
} from './layoutTypes';
import { observatoryRoomTemplates } from './roomTemplates';
import { planDoorway } from './doorGuide';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const layout = published as ObservatoryLayoutDocument;
const original = layout.world.maps[0];
const roomId = original.rooms[0].id;
const east = { roomId, side: 'east' as const, point: { x: 6, y: 6 } };

function emptyLayout() {
  const doc = structuredClone(layout);
  const map = doc.world.maps[0];
  map.rooms = [];
  map.objects = [];
  map.agents = [];
  return doc;
}

describe('guided doorways', () => {
  it.each(['east', 'west', 'north', 'south'] as const)(
    'connects both sides of the %s wall without mutating the draft',
    (side) => {
      const doc = emptyLayout();
      const map = doc.world.maps[0];
      const room = (id: string, x: number, y: number): ObservatoryRoom => ({
        id,
        name: id,
        kind: 'workspace',
        bounds: { x, y, width: 7, height: 7 },
        wallAssetId: 'wall:office-partition',
      });
      map.rooms = [
        room('room:a', 7, 7),
        room(
          'room:b',
          side === 'east' ? 14 : side === 'west' ? 0 : 7,
          side === 'north' ? 0 : side === 'south' ? 14 : 7
        ),
      ];
      const dx = Number(side === 'east') - Number(side === 'west');
      const dy = Number(side === 'south') - Number(side === 'north');
      const step = (d: number) => ({ x: 10 + dx * d, y: 10 + dy * d });
      const before = structuredClone(doc);
      const plan = planDoorway(map, { roomId: 'room:a', side, point: step(3) }, assets, 48)!;
      expect(plan.issue).toBeNull();
      expect(plan.landing).toEqual(step(4));
      const result = applyDoorwayPlan(doc, plan);
      expect(result.issues).toEqual([]);
      expect(result.changed).toBe(true);
      const connected = result.layout.world.maps[0];
      expect(connected.rooms[0].wallDoors).toEqual([step(3)]);
      expect(connected.rooms[1].wallDoors ?? []).toEqual([]);
      for (const [from, to] of [
        [step(0), step(7)],
        [step(7), step(0)],
      ]) {
        expect(resolveObservatoryGridPath(connected, from, to, assets, [], 48)?.at(-1)).toEqual(to);
      }
      expect(applyDoorwayPlan(result.layout, plan).changed).toBe(false);
      expect(doc).toEqual(before);
    }
  );

  it('finds a clear route around the reception furniture and repairs a single-side draft', () => {
    const plan = planDoorway(original, east, assets, 48)!;
    expect(plan.issue).toMatch(/chair|sofa/i);
    expect(plan.entrance).toEqual({ x: 6, y: 4 });
    expect(plan.proposed?.objects).toEqual(original.objects);
    const saved = toggleObservatoryRoomWallCellKind(
      layout,
      original.id,
      roomId,
      { ...east.point, wallSide: 'east' },
      'door'
    ).layout;
    const map = saved.world.maps[0];
    expect(planDoorway(map, east, assets, 48)).toBeNull();
    const warning = inspectObservatoryMap(map, assets).issues.find((i) => i.doorTarget);
    expect(warning?.message).toMatch(/west wall of Common Work Area/);
    const fix = planDoorway(map, warning!.doorTarget!, assets, 48, true)!;
    const repaired = applyDoorwayPlan(saved, fix);
    expect(repaired.changed).toBe(true);
    const updated = repaired.layout.world.maps[0];
    expect(updated.rooms[0].wallDoors).not.toContainEqual(east.point);
    expect(updated.rooms[0].wallDoors).toContainEqual(plan.entrance);
    expect(inspectObservatoryMap(updated, assets).issues).toEqual([]);
    expect(
      resolveObservatoryGridPath(updated, { x: 5, y: 4 }, { x: 8, y: 4 }, assets, [], 48)?.at(-1)
    ).toEqual({ x: 8, y: 4 });
  });

  it('leaves outer walls, corners and fully obstructed walls unchanged', () => {
    const map = structuredClone(original);
    const check = (side: ObservatoryRoomWallSide, x: number, y: number) =>
      planDoorway(map, { roomId, side, point: { x, y } }, assets, 48)!;
    expect(check('west', 0, 4).proposed).toBeNull();
    expect(check('east', 6, 0).proposed).toBeNull();
    map.objects.push({
      ...map.objects[0],
      id: 'barrier',
      blocksMovement: true,
      position: { x: 5, y: 4 },
      size: { width: 1, height: 1 },
      render: undefined,
    });
    expect(check('east', 6, 6).proposed).toBeNull();
  });

  it('repairs one missing edge in a double door without changing its usable lane', () => {
    const doc = emptyLayout();
    const map = doc.world.maps[0];
    const point = { x: 6, y: 3 };
    map.rooms = [
      {
        id: roomId,
        kind: 'workspace',
        name: 'A',
        bounds: { x: 0, y: 0, width: 7, height: 7 },
        wallDoors: [point, { x: 6, y: 4 }],
      },
      {
        id: 'room:b',
        kind: 'workspace',
        name: 'B',
        bounds: { x: 7, y: 0, width: 7, height: 7 },
        wallOpenings: [{ x: 7, y: 4 }],
      },
    ];
    const warnings = inspectObservatoryMap(map, assets).issues.filter((w) => w.doorTarget);
    expect(warnings).toHaveLength(1);
    const plan = planDoorway(map, warnings[0].doorTarget!, assets, 48, true)!;
    expect(plan.issue).toBeNull();
    const repaired = applyDoorwayPlan(doc, plan);
    expect(repaired.changed).toBe(true);
    const updated = repaired.layout.world.maps[0];
    expect(updated.rooms[0]).toEqual(map.rooms[0]);
    expect(updated.rooms[1].wallOpenings).toEqual([{ x: 7, y: 4 }]);
    expect(updated.rooms[1].wallEdgeOpenings).toEqual([{ point: { x: 7, y: 3 }, side: 'west' }]);
    expect(inspectObservatoryMap(updated, assets).issues).toEqual([]);
  });

  it('keeps an already open opposite wall intact and supports a direct single-panel click', () => {
    const plan = planDoorway(original, { ...east, point: { x: 6, y: 4 } }, assets, 48)!;
    const ready = {
      ...plan.proposed!,
      rooms: [original.rooms[0], ...plan.proposed!.rooms.slice(1)],
    };
    expect(planDoorway(ready, { ...east, point: plan.entrance }, assets, 48)).toBeNull();
  });

  it.each(observatoryRoomTemplates)(
    'connects $label to every office template through the central aisle',
    (first) => {
      for (const second of observatoryRoomTemplates) {
        const top = placeObservatoryRoomTemplate(emptyLayout(), original.id, first.id, {
          x: 0,
          y: 0,
        });
        const bottom = placeObservatoryRoomTemplate(top.layout, original.id, second.id, {
          x: 0,
          y: 4,
        });
        expect(top.issues.concat(bottom.issues)).toEqual([]);
        const map = bottom.layout.world.maps[0];
        const plan = planDoorway(
          map,
          { roomId: map.rooms[0].id, side: 'south', point: { x: 3, y: 3 } },
          assets,
          48
        )!;
        expect(plan.issue, second.id).toBeNull();
        const connected = applyDoorwayPlan(bottom.layout, plan);
        expect(connected.changed).toBe(true);
        const from = { x: 3, y: 2 },
          to = { x: 3, y: 6 };
        for (const [start, end] of [
          [from, to],
          [to, from],
        ]) {
          expect(
            resolveObservatoryGridPath(
              connected.layout.world.maps[0],
              start,
              end,
              assets,
              [],
              48
            )?.at(-1),
            second.id
          ).toEqual(end);
        }
      }
    }
  );
});
