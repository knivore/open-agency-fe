import type { ObservatoryGridRect, ObservatoryGridSize } from '../world/grid';

export type Point = { x: number; y: number };

// Live nameplates have a top-centre origin. Start each pass at the natural
// foot position so labels separate again as soon as two agents finish crossing.
type Nameplate = Point & { width: number; height: number };
export function arrangeNameplates(labels: Nameplate[], bounds?: { width: number; height: number }) {
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) {
    const label = labels[i];
    const naturalY = label.y;
    for (let j = 0; j < i; j++) {
      const other = labels[j];
      if (Math.abs(label.x - other.x) < (label.width + other.width) / 2 + 3) {
        label.y = Math.max(label.y, other.y + other.height + 3);
      }
    }
    // A pair sitting at the south wall has no space for a second row.
    // Slide the later name beside its neighbour, keeping both near their seats.
    if (!bounds || label.y + label.height + 4 <= bounds.height) continue;
    const row = labels
      .slice(0, i)
      .filter(
        (other) => naturalY < other.y + other.height + 3 && other.y < naturalY + label.height + 3
      );
    const gap = (other: Nameplate) => (label.width + other.width) / 2 + 3;
    const x = row
      .flatMap((other) => [other.x - gap(other), other.x + gap(other)])
      .sort((a, b) => Math.abs(a - label.x) - Math.abs(b - label.x))
      .find(
        (x) =>
          x >= label.width / 2 &&
          x + label.width / 2 <= bounds.width &&
          Math.abs(x - label.x) <= label.width / 2 &&
          row.every((other) => Math.abs(x - other.x) >= gap(other))
      );
    if (x !== undefined) {
      label.x = x;
      label.y = naturalY;
    }
  }
}

export type Pose = Point & { zoom: number };
export type View = Pose & { width: number; height: number };
export type Shot = 'overview' | 'work' | 'handoff' | 'review';
export type Focus =
  | { kind: 'floor' }
  | { kind: 'room'; id: string }
  | { kind: 'agent'; id: string; shot?: Shot; peer?: string }
  | { kind: 'free'; pose: Pose };

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

// Persist tile coordinates and multiples of fit. A phone and a desktop have different
// aspect ratios, and Phaser scroll offsets are measured before its zoom transform.
export function cameraGeometry(size: ObservatoryGridSize, viewport: ObservatoryGridSize) {
  const { width, height } = size;
  const fit = Math.min(viewport.width / width, viewport.height / height);
  const floor = { x: width / 2, y: height / 2, zoom: 1 };
  function view(pose: Pose): View {
    const zoom = clamp(pose.zoom, 1, 5);
    const w = viewport.width / (fit * zoom),
      h = viewport.height / (fit * zoom);
    const mx = Math.min(w, width) / 2,
      my = Math.min(h, height) / 2;
    return {
      x: clamp(pose.x, mx, width - mx),
      y: clamp(pose.y, my, height - my),
      zoom,
      width: w,
      height: h,
    };
  }
  function room(b: ObservatoryGridRect) {
    // Labels of interior rooms sit just above their north wall, outside the room bounds.
    const headroom = b.y > 0 ? 0.65 : 0;
    return view({
      x: b.x + b.width / 2,
      y: b.y + (b.height - headroom) / 2,
      zoom: Math.max(
        1.25,
        Math.min(viewport.width / (b.width + 0.6), viewport.height / (b.height + 0.6 + headroom)) /
          fit
      ),
    });
  }
  // A pinch moves its midpoint and its scale together. Keep the tile under the fingers fixed.
  function gesture(start: View, from: Point, to: Point, factor: number) {
    const next = view({ ...start, zoom: start.zoom * factor });
    return view({
      x: start.x + from.x * start.width - to.x * next.width,
      y: start.y + from.y * start.height - to.y * next.height,
      zoom: next.zoom,
    });
  }
  function subject(point: Point, shot?: Shot, peer?: Point) {
    if (shot === 'handoff' && peer) {
      // Include both nameplates, even when they approach from opposite doors.
      const zoom = Math.min(
        3,
        viewport.width / (fit * (Math.abs(point.x - peer.x) + 4)),
        viewport.height / (fit * (Math.abs(point.y - peer.y) + 4))
      );
      return view({ x: (point.x + peer.x) / 2, y: (point.y + peer.y) / 2, zoom });
    }
    const zoom = shot === 'overview' ? 2.15 : shot === 'review' ? 3.35 : shot ? 2.75 : 3.1;
    return view({ ...point, zoom });
  }
  function duration(from: View, to: View) {
    const screens = Math.hypot((to.x - from.x) / from.width, (to.y - from.y) / from.height);
    return Math.min(
      950,
      Math.round(320 + screens * 260 + 160 * Math.abs(Math.log(to.zoom / from.zoom)))
    );
  }
  return { fit, floor, view, room, gesture, subject, duration };
}

export function readFocus(value: string | null): Focus | undefined {
  if (!value) return;
  try {
    const focus = JSON.parse(value);
    if (focus?.kind === 'floor') return { kind: 'floor' };
    if ((focus?.kind === 'agent' || focus?.kind === 'room') && typeof focus.id === 'string')
      return { kind: focus.kind, id: focus.id };
    if (
      focus?.kind === 'free' &&
      [focus.pose?.x, focus.pose?.y, focus.pose?.zoom].every(Number.isFinite)
    )
      return focus;
  } catch {
    /* Ignore stale preferences from earlier builds. */
  }
}
