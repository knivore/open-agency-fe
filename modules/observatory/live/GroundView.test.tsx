import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import sharp from 'sharp';
import { afterEach, expect, it } from 'vitest';
import { basicGrounds, kinds, type Grounds } from '../world-sim/grounds';
import { generate } from '../world-sim/generate';
import { getObservatoryModuleAssetRegistry } from '../engine/assets/moduleAssetRegistry';
import { GroundView } from './GroundView';

afterEach(cleanup);
function garden(grounds: Grounds) {
  return (
    <GroundView
      grounds={grounds}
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
    generate(
      [
        { id: 'a', desks: 12 },
        { id: 'b', desks: 4 },
      ],
      'grove'
    ),
  ]) {
    rerender(garden(layout));
    const sprites = container.querySelectorAll('image');
    expect(sprites.length).toBe(layout.items.filter((i) => i.kind !== 'path').length);
    for (const img of sprites) {
      const url = img.getAttribute('href')!;
      expect(url).toMatch(/^\/observatory-assets\/garden\/[a-z-]+\.png$/);
      sources.add(url);
    }
  }
  for (const kind of [...kinds.filter((k) => k !== 'path'), 'fir', 'shrub'])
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
