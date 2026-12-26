import type { Facility } from './grounds';
export const routines = ['off', 'balanced', 'active', 'social'] as const;
export type Routine = (typeof routines)[number];
export function dailyChoice(
  id: string,
  hour: number,
  weather: string,
  routine: Routine,
  turn: number
): Facility[] {
  if (routine === 'off' || hour < 7 || hour >= 21) return [];
  if (weather === 'rain' || weather === 'snow') return ['shelter', 'cafeteria'];
  if (hour >= 12 && hour < 14) return ['cafeteria', 'picnic', 'shelter'];
  if (routine === 'social') return ['games', 'picnic', 'cafeteria', 'shelter'];
  if (routine === 'active')
    return turn % 2 ? ['games', 'gym', 'fountain'] : ['gym', 'games', 'fountain'];
  // Use a stable personal rotation without storing an agent profile.
  const list: Facility[] =
    hour < 11
      ? ['bench', 'gym', 'fountain']
      : hour >= 18
        ? ['shelter', 'bench', 'picnic']
        : ['games', 'picnic', 'fountain', 'gym'];
  const offset = (turn + Array.from(id).reduce((n, c) => n + c.charCodeAt(0), 0)) % list.length;
  return [...list.slice(offset), ...list.slice(0, offset)];
}
export function createSchedule() {
  const freeSince = new Map<string, number>();
  let next = 0,
    cursor = 0;
  return (
    elapsed: number,
    free: string[],
    connected: boolean,
    availableNow: (id: string) => boolean = () => true,
    minimum = 1
  ): string[] => {
    if (!connected) {
      freeSince.clear();
      next = 0;
      return [];
    }
    const available = new Set(free);
    for (const id of freeSince.keys()) if (!available.has(id)) freeSince.delete(id);
    for (const id of free) if (!freeSince.has(id)) freeSince.set(id, elapsed);
    if (elapsed < next) return [];
    const ready = free.filter((id) => elapsed - freeSince.get(id)! >= 30000 && availableNow(id));
    if (ready.length < minimum) return [];
    // One group per window, even when the app wakes after a long pause.
    next = elapsed + 95000;
    const i = cursor++ % ready.length;
    return [...ready.slice(i), ...ready.slice(0, i)];
  };
}
