import { expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { officeEquipment, deskSurfaces } from './officeEquipment';
import { validateObservatoryLayout } from '../world/layoutValidation';
import { getObservatoryFullModuleAssetRegistry } from '../assets/moduleFullAssetRegistry';
import bundled from '../../layouts/publishedLayout.json';

const world = validateObservatoryLayout(bundled).layout!.world;
const assets = new Map(
  getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a])
);
const map = world.maps[0],
  tile = world.grid.tileSize;

it('uses the actual front, keyboard and rear crops from the published layout', () => {
  const { desks, racks } = deskSurfaces(map.objects, assets, tile);
  const desk = desks.get('object:level-1-common-a-desk');
  expect(desk?.screen?.width).toBeGreaterThan(5);
  expect(desk?.keyboard?.y).toBeGreaterThan(desk!.screen!.y);
  const back = desks.get('object:level-1-common-d-desk');
  expect(back?.rear).toBeDefined();
  expect(back?.screen).toBeUndefined();
  expect(racks.length).toBeGreaterThan(0);
});

it('animates only occupied keyboards, reports workload while walking and stops for reduced motion', () => {
  const remove = vi.fn();
  let tick = () => {};
  const graphics = {
    setDepth: vi.fn().mockReturnThis(),
    clear: vi.fn(),
    fillStyle: vi.fn().mockReturnThis(),
    fillRect: vi.fn(),
  };
  const scene = {
    events: { once: vi.fn() },
    add: { graphics: () => graphics },
    time: {
      addEvent: ({ callback }: { callback: () => void }) => {
        tick = callback;
        return { remove };
      },
    },
  } as unknown as Phaser.Scene;
  const paint = officeEquipment(scene, map, assets, tile);
  const visit = {
    purpose: 'desk' as const,
    reducedMotion: false,
    interaction: {
      objectId: 'object:level-1-common-a-desk',
      point: { x: 0, y: 0 },
      action: 'idle' as const,
      direction: 'up' as const,
      offsetPx: { x: 0, y: 0 },
    },
  };
  const active = {
    agentId: 'A',
    workload: 1,
    visit,
    deskMode: 'write' as const,
  };
  paint([active], () => false);
  expect(graphics.fillStyle).toHaveBeenCalledWith(0x93ecff);
  expect(graphics.fillStyle).not.toHaveBeenCalledWith(0xf1bc8b);
  paint([active], () => true);
  expect(graphics.fillStyle).toHaveBeenCalledWith(0xf1bc8b);
  const frame = graphics.fillRect.mock.calls.slice();
  graphics.fillRect.mockClear();
  tick();
  expect(graphics.fillRect.mock.calls).not.toEqual(
    frame.slice(-graphics.fillRect.mock.calls.length)
  );
  paint([{ ...active, visit: { ...visit, reducedMotion: true } }], () => true);
  expect(remove).toHaveBeenCalledOnce();
  graphics.fillStyle.mockClear();
  paint([{ ...active, workload: 0, deskMode: 'wait' }], () => true);
  expect(graphics.fillStyle).toHaveBeenCalledWith(0xffcb70);
  expect(graphics.fillStyle).not.toHaveBeenCalledWith(0xf1bc8b);
  expect(graphics.fillStyle).not.toHaveBeenCalledWith(0x93ecff);
});
