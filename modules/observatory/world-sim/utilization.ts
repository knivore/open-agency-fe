// Occupancy is person-time, in the same unit as the observation window.
// A blocked visit counts one delayed arrival, independent of queue length.
export type Use = { visits: number; occupied: number; blocked: number; diverted: number };
export const emptyUse = (): Use => ({ visits: 0, occupied: 0, blocked: 0, diverted: 0 });
export function addUse(total: Use, delta: Use) {
  total.visits += delta.visits;
  total.occupied += delta.occupied;
  total.blocked += delta.blocked;
  total.diverted += delta.diverted;
}
export type FurnitureUse = Use & {
  id: string;
  room: string;
  action: string;
  label: string;
  capacity: number;
  work?: boolean;
};
export function suggestFurniture(items: readonly FurnitureUse[], duration: number) {
  if (!(duration > 0)) return [];
  const load = (item: FurnitureUse) => item.occupied / (duration * Math.max(item.capacity, 1));
  const pressure = (i: Use) => i.blocked + i.diverted;
  const options = items.filter((i) => !i.work && i.action);
  return options
    .flatMap((item) => {
      // One long stay or one awkward passage is insufficient evidence.
      if (item.visits < 3 || (pressure(item) < 3 && load(item) < 0.55)) return [];
      const spare = options.find(
        (other) =>
          other.id !== item.id &&
          other.action === item.action &&
          pressure(other) === 0 &&
          other.visits < item.visits / 2 &&
          load(other) < 0.2
      );
      const reason =
        pressure(item) >= 3
          ? item.diverted + ' redirected · ' + item.blocked + ' delayed'
          : Math.round(load(item) * 100) + '% occupied';
      const advice = spare
        ? 'Try the quieter option in ' + spare.room + '.'
        : 'Try another station nearby with a separate approach.';
      return [{ item, spare, reason, advice }];
    })
    .sort((a, b) => pressure(b.item) - pressure(a.item) || load(b.item) - load(a.item));
}
