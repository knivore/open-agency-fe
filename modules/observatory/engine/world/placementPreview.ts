import type { OfficePresetId, OfficePresetStyle, OfficeSeatSide } from './officeAssemblies';
export type ObservatoryPlacementRequest =
  | { kind: 'asset'; assetId: string; label: string }
  | {
      kind: 'preset';
      presetId: OfficePresetId;
      style: OfficePresetStyle;
      seatSide: OfficeSeatSide;
      label: string;
    };
