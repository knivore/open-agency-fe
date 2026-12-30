import { expect, it } from 'vitest';
import { getObservatoryPaletteAssets } from './assetsPalette';
import { getObservatoryFurniturePaletteAssets } from './furnitureManifest';

it('assigns the same theme and role to each shared ID in the Builder and manifest', () => {
  const cards = getObservatoryPaletteAssets({ includeUnreviewed: true });
  const manifest = getObservatoryFurniturePaletteAssets({ includeUnreviewed: true });
  const index = new Map(cards.map((card) => [card.assetId, card]));
  const shared = manifest.filter((item) => index.has(item.assetId));
  expect(shared.length).toBeGreaterThan(0);
  expect(
    shared
      .filter((item) => {
        const card = index.get(item.assetId)!;
        return item.themeId !== card.themeId || item.roleId !== card.roleId;
      })
      .slice(0, 5)
      .map((item) => item.assetId)
  ).toEqual([]);
});
