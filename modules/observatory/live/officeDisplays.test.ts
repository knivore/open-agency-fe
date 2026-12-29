import { describe, it, expect } from 'vitest';
import { displayAnchors, onScreen, openingPose } from './officeDisplays';
import { cameraGeometry } from '../engine/rendering/liveCameraGeometry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import bundled from '../layouts/publishedLayout.json';
import { workspaceHref } from '@/components/workspace/workspaceHref';
const [first, second] = validateObservatoryLayout(bundled).layout!.world.maps;
describe('Office dashboard', () => {
  it('fits the complete desktop floor and starts portrait visitors near the entrance', () => {
    expect(openingPose(first.size, 1440, 960)).toBeUndefined();
    const view = cameraGeometry(first.size, { width: 390, height: 844 }).view(
      openingPose(first.size, 390, 844)!
    );
    const visible = displayAnchors(first).filter((a) => {
      const { left, top } = onScreen(a, view);
      return left > 0 && left < 100 && top > 0 && top < 100;
    });
    expect(visible.map((a) => a.display)).toEqual(
      expect.arrayContaining([
        'reviews',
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
