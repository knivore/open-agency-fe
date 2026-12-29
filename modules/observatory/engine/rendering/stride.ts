import { stepMs } from '../../world-sim/journey';
import type { ObservatoryGridPoint as Point } from '../world/grid';
import type { officeSeatPose } from './seatPose';

// The first and last stride include furniture offsets. Keep the apparent speed
// steady without stretching a correction into a long walk after an interruption.
export function strideMs(a: Point, b: Point, tile: number) {
  const distance = Math.hypot(a.x - b.x, a.y - b.y) / tile;
  return Math.round(stepMs * Math.min(1.5, Math.max(0.3, distance)));
}

export function seatApproach(
  pose: Pick<ReturnType<typeof officeSeatPose>, 'spriteX' | 'spriteY' | 'travelY'>,
  cushion: boolean,
  animate: boolean
) {
  if (!animate) return { shiftX: 0, shiftY: pose.travelY };
  // Start a sofa pose at the aisle contact. Keep the logical tile unchanged
  // while the sprite slides to the artwork centre, including sideways seats.
  return cushion ? { shiftX: -pose.spriteX, shiftY: -pose.spriteY } : { shiftX: 0, shiftY: 0 };
}
