import type { ObservatoryCharacterDirection } from '../assets/assetRegistry';

// The office character sheet has 48×96 frames. The first 72 rows contain
// the head and shoulders in both vertical idle views. The other 24 rows
// would show standing legs in front of the desk or through the chair back.
export function officeSeatPose(direction: ObservatoryCharacterDirection, tileSize: number) {
  const px = tileSize / 48;
  const side = direction === 'left' || direction === 'right';
  const down = direction === 'down';
  return {
    scale: side ? 0.84 : 0.78,
    visibleFraction: side ? 1 : 0.75,
    // Positive travel pushes a chair under the far edge. On the near side
    // the high rear shell covers the torso while the head faces the screen.
    travelY: (side ? 0 : down ? 9 : -12) * px,
    spriteX: (side ? (direction === 'right' ? 6 : -6) : 0) * px,
    spriteY: (side ? -3 : down ? 3 : -30) * px,
  };
}
