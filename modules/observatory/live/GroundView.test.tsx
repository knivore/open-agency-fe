import { Campus } from './Campus';
import type { ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import bundled from '../layouts/publishedLayout.json';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanup, render, fireEvent } from '@testing-library/react';
import sharp from 'sharp';
import { afterEach, expect, it } from 'vitest';
import { basicGrounds, kinds, type Grounds } from '../world-sim/grounds';
import { generate } from '../world-sim/generate';
import { getObservatoryModuleAssetRegistry } from '../engine/assets/moduleAssetRegistry';
import { GroundView } from './GroundView';

afterEach(cleanup);
function garden(grounds: Grounds, snow = false) {
  return (
    <GroundView
      grounds={grounds}
      snow={snow}
      walkers={[]}
      night={false}
      buildings={grounds.lots.map((l) => ({ name: l.id, floors: [{}] }))}
    />
  );
}

it('ships a complete transparent outdoor sprite for each occupied tile and leaves paths passable', async () => {
  const grounds = basicGrounds(['office']);
  const { container, rerender } = render(garden(grounds));
  const sources = new Set<string>();
  for (const layout of [
    grounds,
    basicGrounds(['a', 'b']),
    basicGrounds(['cold']),
    generate(
      [
        { id: 'a', desks: 12 },
        { id: 'b', desks: 4 },
      ],
      'grove'
    ),
  ]) {
    rerender(garden(layout, layout.lots[0].id === 'cold'));
    const sprites = container.querySelectorAll('image');
    expect(sprites.length).toBe(layout.items.filter((i) => i.kind !== 'path').length);
    for (const img of sprites) {
      const url = img.getAttribute('href')!;
      expect(url).toMatch(/^\/observatory-assets\/garden\/[a-z-]+\.png$/);
      sources.add(url);
    }
  }
  for (const kind of [
    ...kinds.filter((k) => k !== 'path'),
    'fir',
    'shrub',
    'blossom',
    'maple',
    'parasol',
    'pergola',
    'iron-bench',
    'sunflowers',
    'hydrangea',
    'lanterns',
    'coffee-cart',
    'lotus',
    'cypress',
    'spruce',
  ])
    expect(sources).toContain('/observatory-assets/garden/' + kind + '.png');
  for (const url of sources) {
    const png = sharp(await readFile(join('public', url)));
    const { width, height, hasAlpha } = await png.metadata();
    expect(hasAlpha).toBe(true);
    const pixels = await png.extractChannel('alpha').raw().toBuffer();
    expect(pixels.includes(255)).toBe(true);
    // A clear border guards against a cut-off roof, seat or strip of its neighbour.
    const edges = pixels.filter(
      (_, i) => i < width || i >= width * (height - 1) || i % width === 0 || i % width === width - 1
    );
    expect(edges.some(Boolean), url).toBe(false);
  }
});

it('keeps the entire artwork inside the map even when a tall prop occupies a corner', () => {
  const grounds = basicGrounds(['office']);
  grounds.items = [
    { kind: 'tree', x: 0, y: 0 },
    { kind: 'shelter', x: 23, y: 0 },
    { kind: 'tree', x: 23, y: 13 },
  ];
  const { container } = render(garden(grounds));
  const images = Array.from(container.querySelectorAll('image'));
  expect(images).toHaveLength(3);
  for (const img of images) {
    const translate = img
      .closest('g[transform]')!
      .getAttribute('transform')!
      .match(/[\d.]+/g)!
      .map(Number);
    const n = (name: string) => Number(img.getAttribute(name));
    const left = translate[0] + n('x'),
      top = translate[1] + n('y');
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(left + n('width')).toBeLessThanOrEqual(240);
    expect(top + n('height')).toBeLessThanOrEqual(140);
  }
});

it('keeps the assigned character when arriving at either end of the games table', () => {
  const asset = getObservatoryModuleAssetRegistry().assets.find((a) => a.id === 'human:atlas')!;
  const grounds = basicGrounds(['office']);
  const visitor = {
    asset,
    id: 'alice',
    name: 'Alice',
    point: { x: 19, y: 11 },
    atStop: true,
    object: 'games@20,11',
  };
  const draw = (face: 'right' | 'left' | 'up', moving = false) => (
    <GroundView
      grounds={grounds}
      buildings={[{ name: 'Office', floors: [{}] }]}
      walkers={[{ ...visitor, face, walking: moving ? face : undefined, atStop: !moving }]}
      night={false}
    />
  );
  const { container, rerender } = render(draw('right'));
  const pose = () =>
    Array.from(container.querySelectorAll('image'))
      .find((i) => i.getAttribute('href') === asset.source.uri)
      ?.parentElement?.getAttribute('viewBox');
  expect(pose()).toBe('0 0 48 96');
  expect(container.querySelector('[data-in-use] image')?.getAttribute('href')).toContain(
    '/games.png'
  );
  rerender(draw('left'));
  expect(pose()).toBe('96 0 48 96');
  rerender(draw('up'));
  expect(pose()).toBe('48 0 48 96');
  rerender(draw('right', true));
  expect(pose()).toBe('0 192 48 96');
  expect(container.querySelector('[data-in-use]')).toBeNull();
});

it('varies office silhouettes, keeps the level labels and matches the preview after switching to night', () => {
  const grounds = basicGrounds(['main', 'studio', 'annex']);
  const draw = (night: boolean) => (
    <GroundView
      grounds={grounds}
      buildings={grounds.lots.map((l) => ({ name: l.id, floors: [{}] }))}
      walkers={[]}
      night={night}
    />
  );
  const { container, rerender } = render(draw(false));
  const fronts = () => Array.from(container.querySelectorAll('g[data-facade]'));
  const shape = () => fronts().map((node) => node.getAttribute('data-facade'));
  const daylight = shape();
  expect(new Set(daylight).size).toBe(3);
  expect(fronts().map((node) => node.querySelector('text')?.textContent)).toEqual([
    'A · 1F',
    'B · 1F',
    'C · 1F',
  ]);
  rerender(draw(true));
  expect(shape()).toEqual(daylight);
});
it('brings a distant facility into view and clears its selection when returning to the overview', () => {
  const grounds = basicGrounds(['a', 'b', 'c', 'd', 'e']);
  const maps = grounds.lots.map(({ id }) => ({
    ...(bundled as ObservatoryLayoutDocument).world.maps[0],
    id,
    building: id,
  }));
  const { getByLabelText, container } = render(
    <Campus
      maps={maps}
      grounds={grounds}
      full
      objects={{
        closed: new Set(), available: () => true, change: () => {},
        lamps: new Map(), setLamp: () => {},
      }}
    />
  );
  const grid = getByLabelText('Outdoor grid');
  const initial = grid.getAttribute('viewBox');
  expect(container.querySelector('select')).toBeNull();
  expect(container.querySelector('[aria-label="Fit grounds"]')).toBeNull();
  const games = container.querySelector('[data-outdoor-item="games@20,31"]')!;
  fireEvent.keyDown(games, { key: 'Enter' });
  const [x, y, w, h] = grid.getAttribute('viewBox')!.split(' ').map(Number);
  expect(x).toBeLessThan(205);
  expect(x + w).toBeGreaterThan(205);
  expect(y).toBeLessThan(315);
  expect(y + h).toBeGreaterThan(315);
  expect(container.querySelector('[data-selected] image')?.getAttribute('href')).toContain(
    '/games.png'
  );
  fireEvent.keyDown(grid, { key: '0' });
  expect(grid.getAttribute('viewBox')).toBe(initial);
  expect(container.querySelector('[data-selected]')).toBeNull();
});

it('can fit the grounds while an agent remains selected', () => {
  const { getByLabelText } = render(
    <GroundView
      interactive
      grounds={basicGrounds(['main'])}
      buildings={[{ name: 'Main', floors: [{}] }]}
      night={false}
      selected="alice"
      walkers={[{ id: 'alice', name: 'Alice', point: { x: 20, y: 10 } }]}
    />
  );
  const grid = getByLabelText('Outdoor grid');
  expect(grid.getAttribute('viewBox')).not.toBe('0 0 240 140');
  fireEvent.click(getByLabelText('Fit grounds'));
  expect(grid.getAttribute('viewBox')).toBe('0 0 240 140');
});

it('enters a building from the world and keeps tools out of the full garden', () => {
  const maps = (bundled as ObservatoryLayoutDocument).world.maps;
  const entered: string[] = [];
  const { getByRole, queryByRole } = render(
    <Campus full maps={maps} onEnter={(id) => entered.push(id)} />
  );
  expect(queryByRole('button', { name: 'Back inside' })).toBeNull();
  expect(queryByRole('button', { name: 'Zoom grounds in' })).toBeNull();
  const building = getByRole('button', { name: 'Enter Main' });
  fireEvent.keyDown(building, { key: ' ' });
  expect(entered).toEqual([maps[0].id]);
});
