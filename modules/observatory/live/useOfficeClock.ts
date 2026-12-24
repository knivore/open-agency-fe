import { useEffect, useState } from 'react';

const motionPreference = '(prefers-reduced-motion: reduce)';

// A shared pulse drives break schedules, stale handoff expiry and the camera.
// Hidden tabs skip frames and never replay a backlog of trips when restored.
export function useOfficeClock() {
  const [clock, setClock] = useState(() => ({
    now: Date.now(),
    elapsed: 0,
    reduced: window.matchMedia(motionPreference).matches,
  }));
  useEffect(() => {
    const motion = window.matchMedia(motionPreference);
    let last = performance.now();
    const pulse = () => {
      const time = performance.now();
      const delta = Math.max(0, Math.min(1500, time - last));
      last = time;
      if (document.hidden) return;
      const now = Date.now(),
        reduced = motion.matches;
      setClock((previous) => ({ now, elapsed: reduced ? 0 : previous.elapsed + delta, reduced }));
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
