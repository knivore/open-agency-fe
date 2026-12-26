import type { ViewPreferences } from './preferences';

// A shared clock gives every floor the same simulated sky. No location
// lookup or weather service is involved. Manual scenes keep a fixed sun.
export function skyAt(settings: ViewPreferences, now: number) {
  const local = new Date(now);
  const hour =
    settings.lighting === 'local'
      ? local.getHours() + local.getMinutes() / 60
      : { night: 0, dawn: 6, day: 12, dusk: 18 }[settings.lighting];
  const distance = Math.abs(12 - hour);
  const darkness = Math.max(0, Math.min(1, (distance - 4.5) / 3));
  const warmth = 1 - Math.abs(darkness * 2 - 1);
  const period = darkness === 1 ? 'night' : darkness === 0 ? 'day' : hour < 12 ? 'dawn' : 'dusk';
  const cycle = ['clear', 'clouds', 'rain', 'clouds', 'clear', 'clear', 'snow', 'clouds'] as const;
  const weather =
    settings.weather === 'changing'
      ? cycle[Math.floor(now / 1800000) % cycle.length]
      : (settings.weather ?? 'clear');
  return { darkness, warmth, period, weather };
}
