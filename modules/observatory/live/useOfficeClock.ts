import { useEffect, useRef, useState } from 'react';
import type { Pulse } from './floorTravel';

const motionPreference = '(prefers-reduced-motion: reduce)';

// A shared pulse drives break schedules, stale handoff expiry and the camera.
// Hidden tabs skip frames and never replay a backlog of trips when restored.
export function useOfficeClock(onPulse?: (clock: Pulse) => void) {
  const listener = useRef(onPulse);
  useEffect(() => {
    listener.current = onPulse;
  }, [onPulse]);
  const [clock, setClock] = useState(() => ({
    now: Date.now(),
    elapsed: 0,
    reduced: window.matchMedia(motionPreference).matches,
  }));
  useEffect(() => {
    const motion = window.matchMedia(motionPreference);
    let last = performance.now();
    let elapsed = 0;
    const pulse = () => {
      const time = performance.now();
      const delta = Math.max(0, Math.min(1500, time - last));
      last = time;
      if (document.hidden) return;
      const now = Date.now(),
        reduced = motion.matches;
      elapsed = reduced ? 0 : elapsed + delta;
      const next = { now, elapsed, reduced };
      // Sample the last complete Phaser step in the clock event so that the
      // new floor and the updated roster are committed in one React render.
      listener.current?.(next);
      setClock(next);
    };
    const interval = setInterval(pulse, 1000);
    motion.addEventListener('change', pulse);
    document.addEventListener('visibilitychange', pulse);
    return () => {
      clearInterval(interval);
      motion.removeEventListener('change', pulse);
      document.removeEventListener('visibilitychange', pulse);
    };
  }, []);
  return clock;
}
