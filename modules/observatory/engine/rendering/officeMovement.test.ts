import { describe, expect, it } from 'vitest';
import published from '../../layouts/publishedLayout.json';
import { getObservatoryFullModuleAssetRegistry } from '../assets/moduleFullAssetRegistry';
import { cloneObservatoryLayout } from '../world/layoutEditing';
import { inspectObservatoryMap } from '../world/layoutInspection';
import type { ObservatoryMap, ObservatoryLayoutDocument } from '../world/layoutTypes';
import { pointInGridRect } from '../world/grid';
import { observatoryObjectVisibleBounds } from '../world/objectGeometry';
import {
  isObservatoryGridWalkable,
  isObservatorySeat,
  observatorySeatContact,
  observatoryRoomInteriorBounds,
  pickObservatoryAgentBehaviorTargetPoint,
  pickObservatoryRoomRoamPoint,
  resolveObservatoryGridPath,
  resolveObservatoryObjectInteraction,
} from './agentBehaviorTargets';
import { createOfficeWalkthroughStops, resolveOfficeWalkthroughStop } from './officeWalkthrough';
import { officeSeatPose } from './seatPose';
import { collectObservatoryMapAssetIds, receptionSeat } from '../assets/assetUsage';

const assets = new Map(
  getObservatoryFullModuleAssetRegistry().assets.map((asset) => [asset.id, asset])
);
const maps = (published as ObservatoryLayoutDocument).world.maps;
describe('furnished office movement', () => {
  it('loads a greeter at the reception chair even when the live roster is empty', () => {
    const lobby = { ...maps[0], agents: [] };
    const chair = receptionSeat(lobby);
    expect(chair?.id).toBe('object:level-1-reception-chair');
    expect(collectObservatoryMapAssetIds(lobby)).toContain('human:clio');
    expect(resolveObservatoryObjectInteraction(lobby, chair!, { assetsById: assets })).toMatchObject({
      direction: 'down',
      seatId: chair!.id,
    });
    const missing = { ...lobby, objects: lobby.objects.filter((o) => o !== chair) };
    expect(receptionSeat(missing)).toBeUndefined();
    expect(collectObservatoryMapAssetIds(missing)).not.toContain('human:clio');
    expect(receptionSeat(maps[1])).toBeUndefined();
  });
  it('pulls the chair toward the desk without changing the reserved tile', () => {
    for (const direction of ['up', 'down'] as const) {
      const pose = officeSeatPose(direction, 48);
      const towardDesk = direction === 'up' ? -pose.travelY : pose.travelY;
      expect(towardDesk).toBeGreaterThan(0);
      expect(towardDesk).toBeLessThanOrEqual(12);
      expect(pose.visibleFraction * 96).toBe(72);
      expect(officeSeatPose(direction, 24).travelY).toBe(pose.travelY / 2);
    }
    for (const direction of ['left', 'right'] as const) {
      const pose = officeSeatPose(direction, 48);
      expect(pose.visibleFraction).toBe(1);
      expect(pose.travelY).toBe(0);
      expect(Math.sign(pose.spriteX)).toBe(direction === 'left' ? -1 : 1);
    }
  });
  for (const map of maps) {
    describe(map.name, () => {
      it('keeps the aisles connected even when all chairs are occupied', () => {
        expect(inspectObservatoryMap(map, assets).issues).toEqual([]);
        // The pathfinder may cross an empty chair as a fallback. Reserve the actual
        // foot contacts to catch layouts that depend on someone leaving a seat.
        const occupied = map.objects.map((object) => {
          if (!isObservatorySeat(object)) return object;
          return {
            ...object,
            position: observatorySeatContact(object, assets).point,
            blocksMovement: true,
          };
        });
        expect(inspectObservatoryMap({ ...map, objects: occupied }, assets).disconnected).toEqual(
          []
        );
      });

      it('can approach every floor fixture from the corridor', () => {
        const hall = map.rooms.find((room) => room.name.includes('Corridor'))!;
        const from = pickObservatoryRoomRoamPoint(map, hall, { assetsById: assets })!;
        const seats = map.objects.filter(isObservatorySeat);
        const occupied = seats.map((seat) => observatorySeatContact(seat, assets).point);
        for (const fixture of map.objects.filter((object) => object.blocksMovement)) {
          // A printer or fridge needs its own standing spot, even at a full table.
          const hasSeat = seats.some((seat) => seat.runtime?.targetObjectId === fixture.id);
          const target = resolveObservatoryObjectInteraction(map, fixture, {
            assetsById: assets,
            fromPoint: from,
            occupiedPoints: hasSeat ? [] : occupied,
          });
          expect(target, fixture.id).not.toBeNull();
          const path = resolveObservatoryGridPath(map, from, target!.point, assets);
          expect(path.at(-1) ?? from, fixture.id).toEqual(target!.point);
        }
      });

      for (const room of map.rooms) {
        it(`routes from ${room.name} to every room and workstation`, () => {
          const start = pickObservatoryRoomRoamPoint(map, room, {
            assetsById: assets,
            seed: room.id,
          });
          expect(start).not.toBeNull();
          const targets = map.rooms.map((targetRoom) =>
            pickObservatoryRoomRoamPoint(map, targetRoom, { assetsById: assets, fromPoint: start! })
          );
          targets.push(
            ...map.objects
              .filter((object) => object.runtime?.role === 'workstation')
              .map(
                (object) =>
                  resolveObservatoryObjectInteraction(map, object, {
                    assetsById: assets,
                    fromPoint: start!,
                  })?.point ?? null
              )
          );
          targets.forEach((target) => {
            expect(target, JSON.stringify({ from: start, room: room.name })).not.toBeNull();
            const path = resolveObservatoryGridPath(map, start!, target!, assets);
            expect(path.length > 0 || (start!.x === target!.x && start!.y === target!.y)).toBe(
              true
            );
            let previous = start!;
            path.forEach((point) => {
              expect(isObservatoryGridWalkable(map, point, assets)).toBe(true);
              expect(Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y)).toBe(1);
              previous = point;
            });
          });
        });
      }
      it('centers agents on available chairs and faces the desk', () => {
        const desks = map.objects.filter((object) => object.runtime?.role === 'workstation');
        for (const desk of desks) {
          const interaction = resolveObservatoryObjectInteraction(map, desk, {
            assetsById: assets,
          });
          expect(interaction, desk.id).not.toBeNull();
          const seat = map.objects.find(
            (object) =>
              object.runtime?.targetObjectId === desk.id &&
              object.runtime.role === 'workstation-seat'
          )!;
          const bounds = observatoryObjectVisibleBounds(seat, assets.get(seat.assetId), 48);
          const footX = (interaction!.point.x + 0.5) * 48 + interaction!.offsetPx.x;
          expect(footX, desk.id).toBeCloseTo(bounds.x + bounds.width / 2);
          const above = seat.position.y < desk.position.y;
          expect(interaction!.seatId, desk.id).toBe(seat.id);
          expect(interaction!.point.y, desk.id).toBe(seat.position.y);
          expect(interaction!.direction, desk.id).toBe(above ? 'down' : 'up');
          expect(isObservatoryGridWalkable(map, interaction!.point, assets)).toBe(true);
          expect(interaction!.action, desk.id).toBe('idle');
        }
      });
      it('keeps both the doors and the first interior tiles clear of furniture', () => {
        for (const room of map.rooms.filter((room) => room.bounds.height > 3)) {
          const { minX, minY, maxX, maxY } = observatoryRoomInteriorBounds(room);
          for (const door of room.wallOpenings ?? []) {
            const inside = {
              x: Math.max(minX, Math.min(maxX, door.x)),
              y: Math.max(minY, Math.min(maxY, door.y)),
            };
            expect(isObservatoryGridWalkable(map, door, assets), room.name).toBe(true);
            expect(isObservatoryGridWalkable(map, inside, assets), room.name).toBe(true);
          }
        }
      });
      it('uses a clear aisle to reach each individual seat and faces its own table', () => {
        const seats = map.objects.filter(isObservatorySeat);
        const contacts = seats.map((seat) => observatorySeatContact(seat, assets).point);
        const hall = map.rooms.find((room) => room.name.includes('Corridor'))!;
        const from = pickObservatoryRoomRoamPoint(map, hall, { assetsById: assets })!;
        for (const [index, seat] of seats.entries()) {
          const interaction = resolveObservatoryObjectInteraction(map, seat, {
            assetsById: assets,
            fromPoint: from,
          });
          expect(interaction?.point, seat.id).toEqual(contacts[index]);
          if (seat.assetId.includes('chair-side-')) {
            expect(interaction?.action, seat.id).toBe('sit');
            expect(interaction?.direction, seat.id).toBe(
              seat.assetId.endsWith('right') ? 'right' : 'left'
            );
          }
          const path = resolveObservatoryGridPath(map, from, contacts[index], assets);
          expect(path.at(-1), seat.id).toEqual(contacts[index]);
          for (const step of path.slice(0, -1))
            expect(
              contacts.some((c) => c.x === step.x && c.y === step.y),
              seat.id
            ).toBe(false);
        }
      });
      it('offers the opposite pantry seat when one is occupied', () => {
        const table = map.objects.find((object) => object.runtime?.role === 'break-table')!;
        const first = resolveObservatoryObjectInteraction(map, table, { assetsById: assets })!;
        const second = resolveObservatoryObjectInteraction(map, table, {
          assetsById: assets,
          occupiedPoints: [first.point],
        })!;
        expect([first.action, second.action]).toEqual(['sit', 'sit']);
        expect(second.direction).not.toBe(first.direction);
        expect(second.point).not.toEqual(first.point);
      });
      it('completes a route through every walkthrough stop without teleporting', () => {
        const stops = createOfficeWalkthroughStops(map);
        expect(new Set(stops.map((stop) => stop.roomId)).size).toBe(map.rooms.length);
        const visited = new Set(stops.map((stop) => stop.objectId));
        for (const object of map.objects) {
          if (
            [
              'project-board',
              'pantry-counter',
              'break-table',
              'planning-surface',
              'server-rack',
              'presentation',
            ].includes(object.runtime?.role ?? '')
          )
            expect(visited.has(object.id), object.id).toBe(true);
        }
        expect(
          stops.filter(
            (stop) =>
              stop.objectId &&
              map.objects.find((object) => object.id === stop.objectId)?.runtime?.role ===
                'workstation'
          )
        ).toHaveLength(
          map.objects.filter((object) => object.runtime?.role === 'workstation').length
        );
        let from = map.agents[0].position;
        for (const stop of stops) {
          const interaction = resolveOfficeWalkthroughStop(map, stop, from, assets, 48);
          expect(interaction, stop.label).not.toBeNull();
          expect(
            resolveObservatoryGridPath(map, from, interaction!.point, assets).length > 0 ||
              (from.x === interaction!.point.x && from.y === interaction!.point.y),
            stop.label
          ).toBe(true);
          from = interaction!.point;
        }
      });
    });
  }
  it('does not follow a previous room workstation when entering the pantry', () => {
    const map = cloneObservatoryLayout(published as ObservatoryLayoutDocument).world.maps[0];
    const room = map.rooms.find((room) => room.name === 'Pantry')!;
    const point = pickObservatoryAgentBehaviorTargetPoint(map, {
      agentId: map.agents[0].id,
      targetRoomId: room.id,
      assetsById: assets,
      fromPoint: map.agents[0].position,
    });
    expect(point).not.toBeNull();
    expect(pointInGridRect(point!, room.bounds)).toBe(true);
  });
  it('returns no interaction point for a disconnected room', () => {
    const map: ObservatoryMap = {
      id: 'map:test',
      name: 'Test',
      defaultFloorAssetId: 'floor:test',
      size: { width: 18, height: 8 },
      agents: [],
      rooms: [
        { id: 'room:a', name: 'A', kind: 'workspace', bounds: { x: 0, y: 0, width: 7, height: 8 } },
        {
          id: 'room:b',
          name: 'B',
          kind: 'workspace',
          bounds: { x: 10, y: 0, width: 7, height: 8 },
        },
      ],
      objects: [
        {
          id: 'object:desk',
          assetId: 'furniture:desk',
          position: { x: 12, y: 2 },
          size: { width: 2, height: 2 },
          roomId: 'room:b',
          blocksMovement: true,
        },
      ],
    };
    expect(
      resolveObservatoryObjectInteraction(map, map.objects[0], { fromPoint: { x: 2, y: 3 } })
    ).toBeNull();
  });
  it('avoids stopping on another agent at a workstation', () => {
    const map = maps[0];
    const desk = map.objects.find((object) => object.runtime?.role === 'workstation')!;
    const preferred = resolveObservatoryObjectInteraction(map, desk, { assetsById: assets })!;
    const other = resolveObservatoryObjectInteraction(map, desk, {
      assetsById: assets,
      occupiedPoints: [preferred.point],
    });
    expect(other).not.toBeNull();
    expect(other!.point).not.toEqual(preferred.point);
  });
  it('keeps adjacent destinations clear of an avatar shifted by its chair offset', () => {
    const map = maps[0];
    const desk = map.objects.find(
      (object) => object.id === 'object:level-1-common-a-desk'
    )!;
    const preferred = resolveObservatoryObjectInteraction(map, desk, { assetsById: assets })!;
    const feet = {
      x: (preferred.point.x + 0.5) * 48 + preferred.offsetPx.x,
      y: (preferred.point.y + 0.5) * 48 + preferred.offsetPx.y,
    };
    const other = resolveObservatoryObjectInteraction(map, desk, {
      assetsById: assets,
      occupiedPoints: [preferred.point],
      occupiedFootPositions: [feet],
    });
    expect(other).not.toBeNull();
    const x = (other!.point.x + 0.5) * 48 + other!.offsetPx.x;
    const y = (other!.point.y + 0.5) * 48 + other!.offsetPx.y;
    expect(Math.abs(x - feet.x) >= 48 * 0.9 || Math.abs(y - feet.y) >= 48 * 0.6).toBe(true);
  });
});
