import { useEffect, useState, useSyncExternalStore } from 'react';
import { conditions, weatherURL, skyAt } from './environment';
import styles from './Campus.module.css';

type Reading = {
  data: NonNullable<ReturnType<typeof conditions>>;
  expires: number;
};
type Mode = 'off' | 'locating' | 'unavailable' | 'denied' | 'enabled';

function subscribeVisibility(listener: () => void) {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
}

// Store only the rounded request for this workspace visit. Stop fetching
// indoors, when the tab is hidden, or immediately on opt-out.
export function useGardenWeather(
  outside: boolean,
  now: number,
  enabled: boolean
) {
  const hidden = useSyncExternalStore(
    subscribeVisibility,
    () => document.hidden,
    () => true
  );
  const [mode, setMode] = useState<Mode>('off');
  const [area, setArea] = useState<URL>();
  const [reading, setReading] = useState<Reading>();
  const fresh =
    enabled && reading && now < reading.expires ? reading.data : undefined;
  if (!enabled && mode !== 'off') {
    setReading(undefined);
    setArea(undefined);
    setMode('off');
  } else if (enabled && mode === 'off' && outside && !hidden) {
    setMode('locating');
  }
  useEffect(() => {
    if (hidden || !outside || mode !== 'locating') return;
    let cancelled = false;
    const fail = () => {
      if (!cancelled) setMode('denied');
    };
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (cancelled) return;
          setArea(weatherURL(coords));
          setMode('enabled');
        },
        fail,
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 900000 }
      );
    } catch {
      fail();
    }
    return () => {
      cancelled = true;
    };
  }, [outside, mode, hidden]);
  useEffect(() => {
    if (!outside || mode !== 'enabled' || !area || fresh || hidden) return;
    const abort = new AbortController();
    async function refresh(area: URL) {
      try {
        const response = await fetch(area, {
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(9000)]),
        });
        const data = response.ok && conditions(await response.json());
        if (!data) throw Error('No current conditions');
        if (!abort.signal.aborted)
          setReading({ data, expires: Date.now() + 900000 });
      } catch {
        if (!abort.signal.aborted) {
          setArea(undefined);
          setMode('unavailable');
        }
      }
    }
    void refresh(area);
    return () => abort.abort();
  }, [outside, mode, area, fresh, hidden]);
  return { mode, enabled, live: !!fresh, sky: skyAt(now, fresh) };
}

export function WeatherCredit({
  weather,
}: {
  weather: ReturnType<typeof useGardenWeather>;
}) {
  const { mode, enabled, live, sky } = weather;
  if (!enabled) return null;
  return (
    <small className={styles.weather} role="status">
      {live
        ? { clear: 'Clear', rain: 'Rain', clouds: 'Cloudy', snow: 'Snow' }[
            sky.weather
          ] + ' · '
        : mode === 'denied'
          ? 'Location unavailable. Using local time. '
          : mode === 'unavailable'
            ? 'Weather unavailable. Using local time. '
            : 'Checking local weather… '}
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
        Open-Meteo
      </a>
    </small>
  );
}
