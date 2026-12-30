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

import { navigationMaps } from '../engine/world/stairs';
import type { ObservatoryLayoutDocument, ObservatoryMap } from '../engine/world/layoutTypes';
import published from '../layouts/publishedLayout.json';
import { extraFloors } from './matrix';

const assets = getOfficeAssets();
const registry = getObservatoryFullModuleAssetRegistry();
const { world } = published as ObservatoryLayoutDocument;
export const office = navigationMaps(world.maps, assets, world.grid.tileSize);
export const floors: Record<string, ObservatoryMap> = {
  ...Object.fromEntries(office.map((m, i) => ['office-' + (i + 1), m])),
  ...extraFloors,
};
export const officeVersion = published.metadata.version;
export const tileFor = (map: ObservatoryMap) => (office.includes(map) ? world.grid.tileSize : 48);
export type Stage = {
  game: Phaser.Game;
  engine: typeof Phaser;
  scene: Phaser.Scene;
  map: ObservatoryMap;
  tile: number;
  office: ReturnType<typeof renderObservatoryOfficeMap>;
};
export function stage(map: ObservatoryMap, tileSize: number, dynamic = false) {
  const grid = { tileSize, size: map.size };
  const selected = filterObservatoryRegistryForMap(registry, map);
  const engine = (window as unknown as Window & { Phaser: typeof Phaser }).Phaser;
  return new Promise<Stage>((resolve, reject) => {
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
          const office = renderObservatoryOfficeMap(this, map, grid, { assetRegistry: selected });
          for (const flight of map.stairs ?? []) drawFlight(this, flight, tileSize);

          // The first browser-driven frame has a variable delta. Hold only
          // animations already playing until the fixed-step clock takes over.
          const playing: Phaser.GameObjects.Sprite[] = [];
          for (const item of this.children.list) {
            if (item instanceof engine.GameObjects.Text) item.setVisible(false);
            if (item instanceof engine.GameObjects.Sprite && item.anims.isPlaying) {
              item.anims.pause();
              playing.push(item);
            }
          }
          game.events.once('postrender', () => {
            if (dynamic) {
              game.loop.stop();
              for (const item of playing) item.anims.resume();
            }
            resolve({ engine, game, scene: this, map, tile: tileSize, office });
          });
        },
      },
    });
  });
}
