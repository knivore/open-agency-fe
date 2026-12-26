import { key, isFacility, type Grounds, type Item } from './grounds';
export const switchId = (item: Item) => item.kind + '@' + key(item);
export const interactive = (item: Item) => item.kind === 'lamp' || isFacility(item.kind);
export function readSwitches(grounds: Grounds, value: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(value ?? '[]');
    if (!Array.isArray(parsed)) return [];
    const allowed = new Set(grounds.items.filter(interactive).map(switchId));
    return Array.from(
      new Set(parsed.filter((id): id is string => typeof id === 'string' && allowed.has(id)))
    );
  } catch {
    return [];
  }
}
export function flipped(state: string[], item: Item): string[] {
  if (!interactive(item)) return state;
  const id = switchId(item);
  return state.includes(id) ? state.filter((v) => v !== id) : [...state, id];
}
