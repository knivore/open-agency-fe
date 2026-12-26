import { routines, type Routine } from '../world-sim/routines';
import type { Pose } from '../engine/rendering/liveCameraGeometry';

export type Bookmark =
  | { kind: 'agent'; id: string }
  | { kind: 'room'; floor: string; id: string }
  | { kind: 'view'; floor: string; name: string; pose: Pose };

export type ViewPreferences = {
  routine?: Routine;
  lighting: 'day' | 'dawn' | 'dusk' | 'night' | 'local';
  weather?: 'clear' | 'rain' | 'snow' | 'clouds' | 'changing';
  ambient: boolean;
  bookmarks: Bookmark[];
};
export const initialViews: ViewPreferences = { lighting: 'day', ambient: false, bookmarks: [] };
export const maxViews = 40;
export function bookmarkKey(item: Bookmark) {
  return JSON.stringify(
    item.kind === 'agent'
      ? [item.kind, item.id]
      : [item.kind, item.floor, item.kind === 'room' ? item.id : item.name.toLowerCase()]
  );
}

function text(value: unknown, max = 256): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= max;
}
function parseBookmark(value: unknown): Bookmark | undefined {
  if (!value || typeof value !== 'object') return;
  const { kind, id, floor, name, pose } = value as Record<string, unknown>;
  if (kind === 'agent' && text(id)) return { kind, id };
  if (!text(floor)) return;
  if (kind === 'room' && text(id)) return { kind, floor, id };
  if (kind === 'view' && text(name, 48) && pose && typeof pose === 'object') {
    const { x, y, zoom } = pose as Pose;
    if ([x, y, zoom].every(Number.isFinite) && x >= 0 && y >= 0 && zoom >= 1 && zoom <= 5)
      return { kind, floor, name: name.trim(), pose: { x, y, zoom } };
  }
}

// Persist identities and grid coordinates only. Resolve current names and available
// floors from the signed-in viewer's roster, even when layouts have since changed.
export function parseViews(input: unknown): ViewPreferences | undefined {
  if (!input || typeof input !== 'object') return;
  const { lighting, ambient, bookmarks, weather, routine } = input as Record<string, unknown>;
  if (
    lighting !== 'day' &&
    lighting !== 'dawn' &&
    lighting !== 'dusk' &&
    lighting !== 'night' &&
    lighting !== 'local'
  )
    return;
  if (
    weather !== undefined &&
    weather !== 'clear' &&
    weather !== 'rain' &&
    weather !== 'snow' &&
    weather !== 'clouds' &&
    weather !== 'changing'
  )
    return;
  if (typeof ambient !== 'boolean' || !Array.isArray(bookmarks) || bookmarks.length > maxViews)
    return;
  if (routine !== undefined && !routines.some((r) => r === routine)) return;
  const clean = bookmarks.map(parseBookmark);
  if (!clean.every((v): v is Bookmark => !!v)) return;
  if (new Set(clean.map(bookmarkKey)).size !== clean.length) return;
  return {
    lighting,
    ambient,
    bookmarks: clean,
    ...(routine ? { routine: routine as Routine } : {}),
    ...(weather ? { weather } : {}),
  };
}
