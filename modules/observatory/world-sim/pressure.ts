export type Observation = { key: string; elapsed: number; personMs: number; entries: number };
export const minimumMs = 30000;
export function demand(o: Observation) {
  if (
    !o ||
    ![o.elapsed, o.personMs, o.entries].every((v) => Number.isFinite(v) && v >= 0) ||
    o.elapsed < minimumMs
  )
    return 0;
  // Require both sustained use and repeated movement to duplicate a service.
  // A stationary visitor can protect a room without prompting more furniture.
  const occupants = o.personMs / o.elapsed;
  const rate = (o.entries * 60000) / o.elapsed;
  if (occupants >= 1.25 && rate >= 6) return 2;
  return occupants >= 0.25 || rate >= 8 ? 1 : 0;
}
