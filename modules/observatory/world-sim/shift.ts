import { chooseActivity, lunchStart, periodAt, type Activity } from './activityChoice';
import type { DayRoute } from './day';

export const shiftDuration = 8 * 3600;
const opening = 9 * 60;
export function shiftClock(tick: number) {
  const minute = opening + Math.floor(tick / 60);
  return [Math.floor(minute / 60), minute % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

// A shift samples desk and break visits throughout the day, not the entire
// time at work. Unbooked time is off-map, as in custom rounds.
export function shiftPlan(work: DayRoute[], breaks: DayRoute[]) {
  const schedule = [9 * 60, 10 * 60 + 30, 11 * 60, 12 * 60, 13 * 60 + 30, 15 * 60, 16 * 60];
  return schedule.flatMap((minute, i) => {
    const leisure = i % 2 === 1;
    const pool = leisure ? breaks : work;
    if (!pool.length) return [];
    return [
      {
        pool,
        release: (p: number) => {
          const wave = minute === 12 * 60 ? lunchStart(p) : minute;
          return (wave - opening) * 60 + (p % 15) * 5;
        },
      },
    ];
  });
}

export function shiftChoice(
  pool: readonly DayRoute[],
  start: number,
  person: number,
  recent: Activity[],
  busy: (route: DayRoute) => boolean,
  divert: (route: DayRoute) => void
) {
  const period = periodAt(opening + Math.floor(start / 60), person);
  const options = pool.map((_, i) => {
    const route = pool[(i + person) % pool.length];
    return {
      route,
      action: route.action ?? '',
      resource: route.resource ?? route.id,
      distance: route.out.length - 1,
    };
  });
  const select = (items: typeof options) =>
    chooseActivity(items, { interests: [], recent }, period, recent.length)?.route;
  const preferred = select(options)!;
  if (!busy(preferred)) return preferred;
  // Keep a reachable fallback if the entire pool is busy. The reservation
  // calendar still checks every intermediate edge and the return path.
  const alternative = select(options.filter(({ route }) => !busy(route)));
  if (alternative) divert(preferred);
  return alternative ?? preferred;
}

export function sampleTimes(
  trips: readonly { start: number; end: number }[],
  samples: number,
  duration: number,
  compress: boolean
) {
  if (!samples) return [];
  if (!compress) {
    const stride = Math.max(1, Math.ceil(duration / Math.max(1, samples - 1)));
    const times: number[] = [];
    for (let t = 0; times.length < samples; t = Math.min(duration, t + stride)) {
      times.push(t);
      if (t === duration) break;
    }
    return times;
  }
  // Skip empty hours in playback only. Preserve wall times, all movement
  // counts and the closing frame even for a single simulated visitor.
  const active: number[] = [];
  for (const trip of trips)
    for (
      let t = Math.max(trip.start, (active.at(-1) ?? -1) + 1);
      t < Math.min(trip.end, duration);
      t++
    )
      active.push(t);
  active.push(duration);
  const count = Math.min(active.length, samples);
  return Array.from(
    { length: count },
    (_, i) => active[Math.floor((i * (active.length - 1)) / Math.max(1, count - 1))]
  );
}
