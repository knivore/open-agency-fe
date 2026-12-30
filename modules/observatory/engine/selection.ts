import type { ObservatoryGridRect } from './world/grid';
import type { ObservatoryRoomWallSide } from '@/modules/observatory/engine/world/layoutTypes';

export type ObservatoryCanvasSelectionKind = 'agent' | 'object' | 'room';

export interface ObservatoryCanvasSelection {
  id: string;
  kind: ObservatoryCanvasSelectionKind;
  label: string;
}

export interface ObservatoryCanvasGridClick {
  /** Transient pointer data. Only x and y belong in saved object positions. */
  drag?: { from: { x: number; y: number }; objectId?: string };
  wallSide?: ObservatoryRoomWallSide;
  x: number;
  y: number;
}

export interface ObservatoryCanvasOverlayState {
  anchorX: number;
  anchorY: number;
  kind: 'object' | 'room';
  label: string;
  placement: 'above' | 'below';
}

export interface ObservatoryGridHandlers {
  onGridHover?: (point: ObservatoryCanvasGridClick) => void;
  onGridClick?: (point: ObservatoryCanvasGridClick) => void;
  onRoomResizeCommit?: (roomId: string, bounds: ObservatoryGridRect) => void;
  onSelectionDrag?: (payload: {
    from: ObservatoryCanvasGridClick;
    id: string;
    kind: 'object' | 'room';
    to: ObservatoryCanvasGridClick;
  }) => void;
}
export interface ObservatorySceneHandlers extends ObservatoryGridHandlers {
  selectedFootprints?: () => ObservatoryGridRect[];
}
