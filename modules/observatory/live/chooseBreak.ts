import { chooseActivity, type Preferences } from '../world-sim/activityChoice';
import type { ObservatoryObjectInteraction as Slot } from '../engine/rendering/agentBehaviorTargets';

// Resolve only free candidates, after work, visitors and group reservations.
// Replayed floors without a local observer retain their stable rotation.
export function chooseBreak<T extends { slot: Slot }>(
  candidates: T[],
  id: string,
  turn: number,
  habit: Preferences | undefined,
  taken: readonly Slot[],
  home: Slot['point'],
  range: number,
  steps: (s: T) => number
) {
  const start =
    (turn + Array.from(id).reduce((sum, c) => sum + c.charCodeAt(0), 0)) %
    Math.max(1, candidates.length);
  const choices = [...candidates.slice(start), ...candidates.slice(0, start)];
  if (!habit) return choices.find((s) => steps(s) <= range);
  const options = choices.map((station) => {
    const { slot } = station;
    const distance = Math.abs(home.x - slot.point.x) + Math.abs(home.y - slot.point.y);
    const load = taken.filter(
      (other) =>
        Math.abs(other.point.x - slot.point.x) + Math.abs(other.point.y - slot.point.y) <= 2
    ).length;
    return {
      station,
      action: slot.furniture?.id ?? '',
      resource: slot.propId ?? slot.objectId,
      seat: slot.seatId,
      distance,
      load,
    };
  });
  return chooseActivity(options, habit, habit.period, turn, ({ station }) => {
    const walk = steps(station);
    return walk <= range ? walk : Infinity;
  })?.station;
}
