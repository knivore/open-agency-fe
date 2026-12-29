import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import type { ObservatoryMap } from './layoutTypes';
import type { ObservatoryGridPoint } from './grid';
import {
  attachOfficeAccessory,
  createOfficeAssetAssembly,
  createOfficePreset,
} from './officeAssemblies';
import { placeParts, type FurnitureSetup } from './furnitureCombinations';
import type { OfficePresetId, OfficePresetStyle, OfficeSeatSide } from './officeAssemblies';
export const paletteDragType = 'application/x-open-agency-furniture';
export type ObservatoryPlacementRequest =
  | { kind: 'setup'; setup: FurnitureSetup; label: string }
  | { kind: 'asset'; assetId: string; label: string }
  | {
      kind: 'preset';
      presetId: OfficePresetId;
      style: OfficePresetStyle;
      seatSide: OfficeSeatSide;
      label: string;
    };

// Palette drag, hover and click must use the same assembly and attachment.
export function placementParts(
  request: ObservatoryPlacementRequest,
  point: ObservatoryGridPoint,
  map: ObservatoryMap,
  assets: Map<string, ObservatoryAssetDefinition>,
  tile: number
) {
  if (request.kind === 'setup') return placeParts(request.setup, point, tile);
  if (request.kind === 'preset')
    return createOfficePreset(request.presetId, request.style, point, tile, request.seatSide);
  const asset = assets.get(request.assetId);
  if (!asset) return [];
  const parts = createOfficeAssetAssembly(asset, point, assets, tile);
  if (parts.length) parts[0] = attachOfficeAccessory(parts[0], map, assets);
  return parts;
}
