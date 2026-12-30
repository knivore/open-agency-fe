type Conditions = {
  weather: 'clear' | 'clouds' | 'rain' | 'snow';
  sunrise?: number;
  sunset?: number;
};

// Keep the device position out of saved views and send only a coarse grid cell.
export function weatherURL({
  latitude,
  longitude,
}: Pick<GeolocationCoordinates, 'latitude' | 'longitude'>) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: latitude.toFixed(1),
    longitude: longitude.toFixed(1),
    current: 'weather_code',
    daily: 'sunrise,sunset',
    forecast_days: '1',
    timeformat: 'unixtime',
    timezone: 'auto',
  }).toString();
  return url;
}

// Open-Meteo WMO codes, grouped by the garden art available in both packs.
export function conditions(input: unknown): Conditions | undefined {
  const data = input as {
    current?: { weather_code?: unknown };
    daily?: { sunrise?: unknown[]; sunset?: unknown[] };
  } | null;
  const code = data?.current?.weather_code;
  if (typeof code !== 'number') return;
  const weather = [0, 1].includes(code)
    ? 'clear'
    : [2, 3, 45, 48].includes(code)
      ? 'clouds'
      : [71, 73, 75, 77, 85, 86].includes(code)
        ? 'snow'
        : [
              51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 97,
              99,
            ].includes(code)
          ? 'rain'
          : undefined;
  if (!weather) return;
  const rise = data?.daily?.sunrise?.[0],
    set = data?.daily?.sunset?.[0];
  if (
    typeof rise === 'number' &&
    typeof set === 'number' &&
    Number.isFinite(rise) &&
    Number.isFinite(set) &&
    rise < set
  )
    return { weather, sunrise: rise * 1000, sunset: set * 1000 };
  return { weather };
}

export function skyAt(now: number, current?: Conditions) {
  // Browser-local defaults work offline and before the user enables weather.
  const boundary = (hour: number, observed?: number) => {
    const day = new Date(now);
    if (
      observed !== undefined &&
      new Date(observed).toDateString() === day.toDateString()
    )
      return observed;
    return day.setHours(hour, 0, 0, 0);
  };
  const sunrise = boundary(6, current?.sunrise),
    sunset = boundary(18, current?.sunset);
  const daylight = Math.min(now - sunrise, sunset - now);
  const darkness = Math.max(0, Math.min(1, 0.5 - daylight / 5400000));
  const warmth = 1 - Math.abs(darkness * 2 - 1);
  const period =
    darkness === 1
      ? 'night'
      : darkness === 0
        ? 'day'
        : now < (sunset + sunrise) / 2
          ? 'dawn'
          : 'dusk';
  return {
    darkness,
    warmth,
    period,
    lights: now < sunrise || now >= sunset,
    weather: current?.weather ?? 'clear',
  };
}
