import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { View } from '../engine/rendering/liveCameraGeometry';

export const titles = {
  directory: 'Office directory',
  phone: 'Main Agent',
  running: 'Running work',
  reviews: 'Needs attention',
  activity: 'Workflow activity',
  next: 'Up next',
  breaks: 'Breaks',
  runs: 'Runs',
  handoffs: 'Handoffs',
  browse: 'Browse office',
  agent: 'Agent details',
};
export type Display = keyof typeof titles;
type Anchor = { display: Display; x: number; y: number };

// Bind to the published object's identity. Offsets are in tiles relative to that
// piece of furniture, so editing a room never leaves a control behind.
const bindings: Record<string, [Display, number?, number?]> = {
  'object:level-1-reception-visitor-notice': ['directory', 1, 1.4],
  'object:level-1-reception-counter': ['reviews', 0, 1.15],
  'object:level-1-reception-phone': ['phone', 0, -0.25],
  'object:level-1-common-tasks': ['running', 0, -0.19],
  'object:level-1-lab-screens': ['activity'],
  'object:level-1-lab-printer': ['runs', 0, 1],
  'object:level-1-lounge-board': ['next'],
  'object:level-1-pantry-coffee-loop': ['breaks', 0, 1.1],
  'object:level-2-medium-display': ['handoffs'],
  'object:level-2-small-a-board': ['next'],
  'object:level-2-war-phone': ['phone', 0, -0.25],
  'object:level-2-war-review-lamp': ['reviews'],
  'object:level-2-war-screens': ['running'],
  'object:level-2-war-telemetry': ['activity'],
  'object:level-2-war-board': ['runs'],
  'object:level-2-pantry-coffee': ['breaks', 0, 1.35],
  'object:level-2-medium-notice': ['directory', 0, 1.25],
};
export function displayAnchors(
  floor: Pick<ObservatoryMap, 'size' | 'objects'>
) {
  const anchors: Anchor[] = [];
  for (const object of floor.objects) {
    const binding = bindings[object.id];
    if (!binding) continue;
    const [display, dx = 0, dy = 0] = binding;
    anchors.push({
      display,
      x: object.position.x + (object.size?.width ?? 1) / 2 + dx,
      y: object.position.y + (object.size?.height ?? 1) / 2 + dy,
    });
  }
  // Custom and themed floors can omit any station. Their directory is an
  // ephemeral entrance sign, never a mutation of the map or its walkable grid.
  if (!anchors.some((a) => a.display === 'directory'))
    anchors.push({
      display: 'directory',
      x: floor.size.width / 2,
      y: floor.size.height - 1.4,
    });
  return anchors.map(({ display, x, y }) => ({
    display,
    x: Math.min(floor.size.width - 1, Math.max(1, x)),
    y: Math.min(floor.size.height - 0.7, Math.max(0.7, y)),
  }));
}

export function onScreen(point: Pick<Anchor, 'x' | 'y'>, view: View) {
  return {
    left: (0.5 + (point.x - view.x) / view.width) * 100,
    top: (0.5 + (point.y - view.y) / view.height) * 100,
  };
}

// Portrait screens would otherwise show a narrow strip of office between two
// large margins. Keep reception and the work board in reach on the first visit.
export function openingPose(
  size: ObservatoryMap['size'],
  width: number,
  height: number
) {
  if (width >= 700 || height <= width || !width) return;
  const zoom = Math.min(1.9, (size.width * height) / (size.height * width));
  if (zoom > 1) return { x: 0, y: 0, zoom };
}
