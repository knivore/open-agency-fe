// Shared by live visits and the portable, anonymous workday simulation.
// The caller owns consent, availability, route limits and work priorities.
export type Activity = { action: string; resource: string };
export type Preferences = {
  interests: readonly string[];
  recent?: readonly Activity[];
  seat?: string;
  period?: Period;
};
export type Period = 'morning' | 'lunch' | 'afternoon' | 'evening';
export const lunchStart = (index: number) => 12 * 60 + (index % 4) * 15;

export function periodAt(minute: number, index: number): Period {
  const start = lunchStart(index);
  if (minute >= start && minute < start + 45) return 'lunch';
  if (minute < 7 * 60 || minute >= 18 * 60) return 'evening';
  return minute < 12 * 60 ? 'morning' : 'afternoon';
}
const routines: Record<Period, readonly string[]> = {
  morning: ['coffee', 'tea', 'brew', 'water', 'read', 'plant'],
  lunch: ['table', 'serve', 'snack', 'prepare', 'microwave', 'cook', 'toast', 'fridge', 'oven'],
  afternoon: ['water', 'drink', 'snack', 'read', 'notes', 'browse', 'board'],
  evening: ['relax', 'relax-left', 'plant', 'sit', 'read', 'tea'],
};
export function isMeal(action: string) {
  return routines.lunch.includes(action);
}
export function priorities(habit: Preferences, turn: number) {
  const preferred = turn % 3 === 2 ? [] : habit.interests;
  const routine = habit.period ? routines[habit.period] : [];
  return habit.period === 'lunch' ? [...routine, ...preferred] : [...preferred, ...routine];
}

type Option = Activity & { distance: number; seat?: string; load?: number };
export function chooseActivity<T extends Option>(
  choices: readonly T[],
  habit: Preferences,
  period: Period | undefined,
  turn: number,
  resolve?: (item: T) => number
): T | undefined {
  const interests = turn % 3 === 2 ? [] : habit.interests;
  const recent = habit.recent ?? [];
  function estimate(item: T) {
    const rank = interests.indexOf(item.action);
    const routine = period && routines[period].includes(item.action);
    const repeat = recent.findIndex((last) => last.resource === item.resource);
    return (
      (rank < 0 ? 0 : 60 / (rank + 1)) +
      (routine ? (period === 'lunch' ? 120 : 9) : 0) +
      (turn % 3 === 1 && habit.seat && habit.seat === item.seat ? 32 : 0) -
      (repeat < 0 ? 0 : 52 / (repeat + 1)) -
      (recent[0]?.action === item.action ? 15 : 0) -
      item.distance * 0.5 -
      Math.min(24, (item.load ?? 0) * 6)
    );
  }
  let best: T | undefined,
    bestScore = -Infinity;
  // Direct grid distance is a lower bound. Resolve actual walks in order of
  // best possible score and skip pathfinding once a winner is guaranteed.
  const ranked = choices.map((item) => ({ item, score: estimate(item) }));
  if (resolve) ranked.sort((a, b) => b.score - a.score);
  for (const { item, score } of ranked) {
    if (!Number.isFinite(item.distance) || item.distance < 0) continue;
    if (resolve && score <= bestScore) break;
    const distance = resolve ? resolve(item) : item.distance;
    if (!Number.isFinite(distance) || distance < item.distance) continue;
    const actual = score - (distance - item.distance) * 0.5;
    if (actual > bestScore) {
      best = item;
      bestScore = actual;
    }
  }
  return best;
}
