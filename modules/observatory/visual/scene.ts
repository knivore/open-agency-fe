import { checkSeats } from './seating';
import { inspectFloor } from './review';
import { gallery, catalogue } from './gallery';

import type Phaser from 'phaser';
import {
  getOfficeAssets,
  getObservatoryFullModuleAssetRegistry,
} from '../engine/assets/moduleFullAssetRegistry';
import { filterObservatoryRegistryForMap } from '../engine/assets/assetUsage';
import {
  createObservatoryRegistryAnimations,
  ensureObservatoryFallbackTexture,
  loadObservatoryRegistryAssets,
} from '../engine/assets/phaserAssetLoader';
import { renderObservatoryOfficeMap } from '../engine/rendering/officeMapRenderer';
import { drawFlight } from '../engine/rendering/stairArtwork';

import { navigationMaps, stairIssues } from '../engine/world/stairs';
import type { ObservatoryLayoutDocument, ObservatoryMap } from '../engine/world/layoutTypes';
import published from '../layouts/publishedLayout.json';
import { extraFloors, roomBands } from './matrix';

const assets = getOfficeAssets();
const registry = getObservatoryFullModuleAssetRegistry();
const { world } = published as ObservatoryLayoutDocument;
const office = navigationMaps(world.maps, assets, world.grid.tileSize);
const floors: Record<string, ObservatoryMap> = {
  ...Object.fromEntries(office.map((m, i) => ['office-' + (i + 1), m])),
  ...extraFloors,
};
const sheets = gallery(office[0]);
export const officeVersion = published.metadata.version;
const tileFor = (map: ObservatoryMap) => (office.includes(map) ? world.grid.tileSize : 48);
const inspected = new Map(
  Object.values(floors).map((map) => [map, inspectFloor(map, tileFor(map))])
);
export function inspect() {
  const reports = Object.entries(floors).map(([name, map]) => {
    const index = office.indexOf(map);
    const { occupants, ...result } = inspected.get(map)!;
    return {
      name,
      label: map.name,
      seats: occupants.length,
      ...result,
      stairs: index < 0 ? [] : stairIssues(office, index),
    };
  });
  return { reports, catalogue };
}
export const names = Object.keys(floors)
  .flatMap((key) => [key, key + '-occupied'])
  .concat(Object.keys(sheets));
export async function capture(name: string) {
  const occupied = name.endsWith('-occupied');
  const floor = sheets[name] ?? floors[name.replace(/-occupied$/, '')];
  const tileSize = tileFor(floor);
  const map = {
    ...floor,
    rooms: sheets[name] ? [] : floor.rooms,
    agents: occupied ? inspected.get(floor)!.occupants : [],
  };
  const grid = { tileSize, size: map.size };
  const selected = filterObservatoryRegistryForMap(registry, map);
  const regions = floor.rooms.flatMap((room) =>
    roomBands(room).map(({ x, y, width, height }) => ({
      name: room.name,
      x: x * tileSize,
      y: y * tileSize,
      width: width * tileSize,
      height: height * tileSize,
    }))
  );
  const engine = (window as unknown as Window & { Phaser: typeof Phaser }).Phaser;
  return new Promise<{ png: string; regions: typeof regions; hidden: string[] }>(
    (resolve, reject) => {
      const game = new engine.Game({
        type: engine.CANVAS,
        width: map.size.width * tileSize,
        height: map.size.height * tileSize,
        render: { pixelArt: true, antialias: false, roundPixels: true },
        audio: { noAudio: true },
        banner: false,
        backgroundColor: '#eaf4f8',
        scene: {
          preload(this: Phaser.Scene) {
            this.load.on('loaderror', (file: Phaser.Loader.File) =>
              reject(new Error('Missing ' + file.key))
            );
            loadObservatoryRegistryAssets(this, selected);
          },
          create(this: Phaser.Scene) {
            for (const id of [...map.agents, ...map.objects].map((o) => o.assetId)) {
              if (!this.textures.exists(id)) {
                reject(Error('Missing texture ' + id));
                game.destroy(true);
                return;
              }
            }
            ensureObservatoryFallbackTexture(this);
            createObservatoryRegistryAnimations(this, selected);
            renderObservatoryOfficeMap(this, map, grid, { assetRegistry: selected });
            for (const flight of map.stairs ?? []) drawFlight(this, flight, tileSize);
            // Compare the same animation frame and omit platform-dependent font rasterization.
            for (const item of this.children.list) {
              if (item instanceof engine.GameObjects.Text) item.setVisible(false);
              if (item instanceof engine.GameObjects.Sprite) item.anims.pause();
            }
            game.events.once('postrender', async () => {
              try {
                const png = game.canvas.toDataURL('image/png');
                const hidden = map.agents.length
                  ? await checkSeats(game, engine, this, map, tileSize)
                  : [];
                resolve({ png, regions, hidden });
              } catch (e) {
                reject(e);
              } finally {
                game.destroy(true);
              }
            });
          },
        },
      });
    }
  );
}
