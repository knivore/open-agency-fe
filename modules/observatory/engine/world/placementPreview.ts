import type { FurnitureSetup } from './furnitureCombinations';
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
