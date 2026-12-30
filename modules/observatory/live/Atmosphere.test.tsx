import { afterEach, it, expect, vi } from 'vitest';
import { cleanup, render, fireEvent } from '@testing-library/react';
import { GardenExit, lampFixtures, Lamps } from './Atmosphere';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import { getObservatoryFullModuleAssetRegistry } from '../engine/assets/moduleFullAssetRegistry';
import { validateObservatoryLayout } from '../engine/world/layoutValidation';
import { organize } from './organization';
import { workstations } from './stations';
import { placeRoster } from './placement';
import { createFloorSimulation } from './simulation';
import { showWork } from './officeSignals';
import bundled from '../layouts/publishedLayout.json';

afterEach(cleanup);
it('lights the occupied desk during work, respects manual overrides and releases it after work', () => {
  const layout = validateObservatoryLayout(bundled).layout!;
  const assets = new Map(
    getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a])
  );
  const stations = workstations(layout, assets);
  const assignments = organize(
    [{ id: 'sunny', department: 'General' }],
    stations,
    []
  );
  const { maps, ids } = placeRoster(
    layout,
    [{ id: 'sunny', name: 'Sunny' }],
    assets,
    { stations, assignments }
  );
  const floor = maps[0],
    tile = layout.world.grid.tileSize;
  const view = {
    x: floor.size.width / 2,
    y: floor.size.height / 2,
    ...floor.size,
    zoom: 1,
  };
  const camera = {
    subscribe: () => () => {},
    overview: () => view,
  } as unknown as LiveCamera;
  const toggle = vi.fn();
  const props = { camera, lamps: lampFixtures(floor, assets, tile), floorId: floor.id, toggle };
  const simulate = createFloorSimulation(floor, ids, assets, tile);
  const work = [
    {
      key: 'run:1',
      title: 'Draft',
      agentId: 'sunny',
      status: 'running',
      approval: false,
    },
  ];
  const states = showWork(simulate(work, 0, 0, false), ids, work);
  const working = new Set(
    states.filter((s) => s.deskMode).map((s) => s.targetObjectId)
  );
  const { container, rerender } = render(
    <Lamps {...props} working={working} overrides={new Map()} />
  );
  const desk = container.querySelector(
    '[data-lamp="object:level-1-common-a-lamp"]'
  )!;
  expect(desk.getAttribute('aria-pressed')).toBe('true');
  expect(container.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
  fireEvent.click(desk);
  const id = floor.id + '/object:level-1-common-a-lamp';
  expect(toggle).toHaveBeenCalledWith(id, false);
  rerender(
    <Lamps {...props} working={working} overrides={new Map([[id, false]])} />
  );
  expect(desk.getAttribute('aria-pressed')).toBe('false');
  rerender(<Lamps {...props} working={new Set()} overrides={new Map()} />);
  expect(container.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
});

it('keeps the garden exit on the corridor wall as the camera moves', () => {
  const layout = validateObservatoryLayout(bundled).layout!;
  const floor = layout.world.maps[0];
  const assets = new Map(
    getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a])
  );
  const view = {
    x: floor.size.width / 2,
    y: floor.size.height / 2,
    ...floor.size,
    zoom: 1,
  };
  const exit = vi.fn();
  const door = (x: number) => {
    const snapshot = { ...view, x };
    const camera = {
      subscribe: () => () => {},
      overview: () => snapshot,
    } as unknown as LiveCamera;
    return (
      <GardenExit
        camera={camera}
        floor={floor}
        assets={assets}
        tile={layout.world.grid.tileSize}
        onExit={exit}
      />
    );
  };
  const { getByRole, rerender, queryByRole } = render(door(view.x));
  const button = getByRole('button', { name: 'Exit to garden' });
  expect(parseFloat(button.style.left)).toBeLessThan(5);
  expect(parseFloat(button.style.top)).toBeCloseTo(44.73, 1);
  fireEvent.click(button);
  expect(exit).toHaveBeenCalledOnce();
  rerender(door(view.x + 10));
  expect(queryByRole('button')).toBeNull();
});
