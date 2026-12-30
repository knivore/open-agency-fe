import { describe, it, expect } from 'vitest';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { displayAnchors as project, onScreen } from './officeDisplays';
import { cameraGeometry } from '../engine/rendering/liveCameraGeometry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import bundled from '../layouts/publishedLayout.json';
import { workspaceHref } from '@/components/workspace/workspaceHref';
const [first, second] = validateObservatoryLayout(bundled).layout!.world.maps;
const assets = new Map(
  getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a])
);
const displayAnchors = (floor: Parameters<typeof project>[0]) =>
  project(floor, assets, 48);
describe('Office dashboard', () => {
  it('uses the painted objects, including the coffee maker inside the kitchenette', () => {
    const firstFloor = displayAnchors(first);
    const upstairs = displayAnchors(second);
    const center = (
      list: ReturnType<typeof project>,
      id: string,
      x: number,
      y: number
    ) => {
      const target = list.find((a) => a.objectId === id);
      expect(target?.x).toBeCloseTo(x, 1);
      expect(target?.y).toBeCloseTo(y, 1);
    };
    center(firstFloor, 'object:level-1-executive-primary-desk', 15, 18.594);
    center(firstFloor, 'object:level-1-reception-chair', 3, 3.4375);
    center(firstFloor, 'object:level-1-lab-printer', 7.66, 18.94);
    center(firstFloor, 'object:level-1-common-printer', 18.5, 1.91);
    center(firstFloor, 'object:level-1-pantry-coffee-loop', 22.5, 1.53);
    center(upstairs, 'object:level-2-medium-notice', 11.78, 2.06);
    center(upstairs, 'object:level-2-war-phone', 9.69, 18.43);
    center(upstairs, 'object:level-2-pantry-coffee', 24.5, 16.53);
    center(upstairs, 'object:level-2-war-room-printer', 20.64, 17.14);
  });
  it('limits each readout to the original wall art on both floors', () => {
    const checks = [
      [first, 'running', 'common-tasks', 11 * 48 + 21, 4, 120, 65],
      [first, 'reviews', 'executive-whiteboard', 11 * 48, 14 * 48 + 3, 90, 69],
      [first, 'next', 'lounge-board', 23 * 48 + 12, 9 * 48 + 9, 144, 78],
      [first, 'activity', 'lab-screens', 4 * 48, 11 * 48, 128, 96],
      [second, 'running', 'war-screens', 4 * 48, 15 * 48, 128, 96],
      [second, 'reviews', 'war-board', 17 * 48, 15 * 48 + 9, 144, 78],
      [second, 'next', 'small-a-board', 18 * 48, 48 + 9, 144, 78],
      [second, 'handoffs', 'medium-display', 6 * 48 + 24, 48 + 9, 144, 78],
      [second, 'activity', 'war-telemetry', 8 * 48, 15 * 48, 128, 96],
    ] as const;
    for (const [floor, display, id, x, y, width, height] of checks) {
      const anchor = displayAnchors(floor).find((a) => a.display === display)!;
      expect(anchor.objectId).toBe(
        'object:level-' + (floor === first ? 1 : 2) + '-' + id
      );
      expect(anchor.x * 48).toBeCloseTo(x + width / 2);
      expect(anchor.y * 48).toBeCloseTo(y + height / 2);
      expect(anchor.fixture).toEqual({
        width: width / 48,
        height: height / 48,
      });
    }
  });
  it('places the receptionist name under the painted counter and leaves other signs unlabelled', () => {
    const directory = (floor: typeof first) => displayAnchors(floor).find((a) => a.display === 'directory')!;
    const anchor = directory(first);
    const bottom = anchor.y + anchor.fixture.height / 2;
    expect(bottom + anchor.fixture.nameplateOffset!).toBeCloseTo(4 + (78 + 4) / 48);
    expect(directory(second).fixture.nameplateOffset).toBeUndefined();
  });
  it('moves the directory with the receptionist and keeps the counter available for chat', () => {
    const counter = 'object:level-1-reception-counter';
    const moved = {
      ...first,
      objects: first.objects.map((o) =>
        o.id === counter || o.runtime?.targetObjectId === counter
          ? { ...o, position: { ...o.position, x: o.position.x + 1 } }
          : o
      ),
    };
    const anchors = project(moved, assets, 48, new Map([[counter, 'concierge']]));
    expect(anchors.filter((a) => a.display === 'directory')).toMatchObject([
      { objectId: 'object:level-1-reception-chair', x: 4, y: 3.4375, receptionist: { id: 'human:clio' } },
    ]);
    expect(anchors.find((a) => a.objectId === counter)?.occupant).toBe('concierge');
    expect(anchors.find((a) => a.display === 'directory')?.fixture.nameplateOffset).toBeUndefined();
    expect(displayAnchors(second).find((a) => a.display === 'directory')?.objectId)
      .toBe('object:level-2-medium-notice');
  });
  it('opens Main Agent at the executive desk while the receptionist keeps their own chat', () => {
    const desk = 'object:level-1-executive-primary-desk';
    const counter = 'object:level-1-reception-counter';
    const owners = new Map([[desk, 'lead'], [counter, 'concierge']]);
    const anchors = project(first, assets, 48, owners, [], 'lead');
    expect(anchors.filter((a) => a.display === 'phone')).toMatchObject([
      { objectId: desk, occupant: undefined },
    ]);
    expect(anchors.filter((a) => a.display === 'chat')).toMatchObject([
      { objectId: counter, occupant: 'concierge' },
    ]);
  });
  it('moves Main Agent controls with the executive desk even when unoccupied', () => {
    const desk = first.objects.find((o) => o.id === 'object:level-1-executive-primary-desk')!;
    const moved = { ...desk, position: { x: 6, y: 8 } };
    const target = displayAnchors({ ...first, objects: [moved] }).find(
      (a) => a.display === 'phone'
    );
    expect(target?.x).toBeCloseTo(7);
    expect(target?.y).toBeCloseTo(8.594);
  });
  it('keeps a different executive occupant reachable separately from Main Agent', () => {
    const desk = 'object:level-1-executive-primary-desk';
    const anchors = project(first, assets, 48, new Map([[desk, 'director']]), [], 'lead');
    expect(anchors.find((a) => a.display === 'phone')?.objectId).toBe(desk);
    expect(anchors.find((a) => a.occupant === 'director')).toMatchObject({
      display: 'chat',
      objectId: 'object:level-1-executive-primary-chair',
    });
  });
  it('keeps all three boards on the fitted portrait floor', () => {
    const geometry = cameraGeometry(first.size, { width: 390, height: 844 });
    const view = geometry.view(geometry.floor);
    const visible = displayAnchors(first).filter((a) => {
      const { left, top } = onScreen(a, view);
      return left > 0 && left < 100 && top > 0 && top < 100;
    });
    expect(visible.map((a) => a.display)).toEqual(
      expect.arrayContaining([
        'reviews',
        'next',
        'running',
        'directory',
        'activity',
        'phone',
        'runs',
      ])
    );
  });
  it('tracks a moved board and keeps the original placement untouched', () => {
    const board = first.objects.find(
      (o) => o.id === 'object:level-1-common-tasks'
    )!;
    const initial = displayAnchors(first).find((a) => a.display === 'running')!;
    const changed = displayAnchors({
      ...first,
      objects: [
        { ...board, position: { ...board.position, x: board.position.x + 2 } },
      ],
    });
    expect(changed.find((a) => a.display === 'running')?.x).toBeCloseTo(
      initial.x + 2
    );
    expect(board.position.x).toBe(11);
  });
  it('keeps navigation when a custom map has no furniture', () => {
    expect(
      displayAnchors({ size: first.size, objects: [] }).map((a) => a.display)
    ).toEqual(['directory']);
    expect(displayAnchors(second).map((a) => a.display)).toEqual(
      expect.arrayContaining([
        'directory',
        'activity',
        'handoffs',
        'phone',
        'reviews',
        'runs',
        'running',
        'next',
        'breaks',
      ])
    );
  });
  it('projects through landscape and portrait letterboxing and camera zoom', () => {
    const landscape = cameraGeometry(
      { width: 10, height: 10 },
      { width: 1000, height: 500 }
    );
    const portrait = cameraGeometry(
      { width: 10, height: 10 },
      { width: 500, height: 1000 }
    );
    expect(onScreen({ x: 0, y: 0 }, landscape.view(landscape.floor))).toEqual({
      left: 25,
      top: 0,
    });
    expect(onScreen({ x: 0, y: 0 }, portrait.view(portrait.floor))).toEqual({
      left: 0,
      top: 25,
    });
    expect(
      onScreen({ x: 1, y: 2 }, portrait.view({ x: 2, y: 3, zoom: 5 }))
    ).toEqual({ left: 0, top: 25 });
  });
  it('keeps the floor and exact run identity on old links without forwarding unrelated controls', () => {
    expect(
      workspaceHref({
        view: 'observatory',
        focus: 'run:a&b',
        floor: 'map:level-2',
        next: '//example.com',
      })
    ).toBe('/workspace?focus=run%3Aa%26b&floor=map%3Alevel-2');
    expect(workspaceHref({ view: 'observatory' })).toBe('/workspace');
  });
});
