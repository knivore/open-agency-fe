import { useState, useEffect } from 'react';

export type ReplayCursor = ReturnType<typeof useReplayCursor>;

// Anchor to identity so a late arrival before the paused event cannot move the playhead.
export function useReplayCursor(
  events: readonly { id: string }[],
  run: string,
  initial?: string | null,
  enabled = true
) {
  const key = JSON.stringify([run, initial, enabled]);
  const start = { key, id: initial || '', moving: false, speed: 1, arrival: 0 };
  const [state, update] = useState(start);
  if (state.key !== key) update(start);
  const { id, moving, speed, arrival } = state.key === key ? state : start;
  const position = id ? events.findIndex((e) => e.id === id) + 1 : 0;
  const missing = Boolean(id && !position);
  const playing = enabled && moving && !missing && position < events.length;
  const next = events[position]?.id;
  const seek = (n: number) =>
    update((s) => ({
      ...s,
      moving: false,
      arrival: 0,
      id: events[Math.min(n, events.length) - 1]?.id ?? '',
    }));
  const pause = () => update((s) => ({ ...s, moving: false, arrival: 0 }));
  useEffect(() => {
    if (!playing || !next) return;
    const stop = () => {
      if (document.hidden) pause();
    };
    if (document.hidden) {
      stop();
      return;
    }
    document.addEventListener('visibilitychange', stop);
    const timer = window.setTimeout(
      () =>
        update((s) =>
          s.key === key && s.id === id && s.moving
            ? { ...s, id: next, arrival: s.arrival + 1, moving: position + 1 < events.length }
            : s
        ),
      1000 / speed
    );
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [id, key, next, playing, position, speed, events.length]);
  return {
    position,
    playing,
    speed,
    missing,
    arrival,
    seek,
    pause,
    play: () =>
      update((s) => ({
        ...s,
        id: missing || position === events.length ? '' : id,
        moving: true,
        arrival: 0,
      })),
    setSpeed: (value: number) => update((s) => ({ ...s, speed: value })),
  };
}
