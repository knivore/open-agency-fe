import { useEffect, useState } from 'react';
import { Input } from '@/components/library/shadcn/input';
import { simulateDay, type DayOptions } from '../world-sim/day';
import { dayRoutes, exportDay } from './routes';
import { message, Plan, type Model } from './ui';
import styles from './studio.module.css';

const fields = [
  ['people', 'Visitors', 1, 1000],
  ['visits', 'Rounds', 1, 8],
  ['interval', 'Arrival gap', 0, 60],
  ['stay', 'Stay', 1, 60],
  ['deadline', 'End tick', 1, 1000000],
] as const;
export function Day({ report, assets, index }: Model) {
  const [options, setOptions] = useState<DayOptions>({
    people: 30,
    visits: 3,
    interval: 2,
    stay: 8,
    deadline: 50000,
  });
  const [run, setRun] = useState<{
    source: typeof report;
    result: ReturnType<typeof simulateDay>;
    options: DayOptions;
    routes: ReturnType<typeof dayRoutes>;
  }>();
  const [tick, setTick] = useState(0),
    [playing, setPlaying] = useState(false),
    [error, setError] = useState('');
  const [heat, setHeat] = useState(true);
  const day = run?.source === report ? run.result : undefined;
  const last = (day?.frames.length ?? 1) - 1;
  useEffect(() => {
    if (!playing || !day || tick >= last) return;
    const handle = setTimeout(() => setTick((t) => t + 1), 120);
    return () => clearTimeout(handle);
  }, [day, playing, last, tick]);
  const frame = day?.frames[tick] ?? [],
    prefix = index + '/';
  const here = frame.filter((v) => v.tile.startsWith(prefix));
  const values = [...((heat ? day?.traffic : day?.queues) ?? [])]
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, count]): [string, number] => [key.slice(prefix.length), count])
    .sort((a, b) => b[1] - a[1]);
  const tile = report.tile;
  return (
    <div className={styles.stack}>
      <p>
        Anonymous visitors alternate between work and breaks, returning to the entrance after each
        round. Gaps and stays use simulation ticks. No workflows run.
      </p>
      <div className={styles.line}>
        {fields.map(([key, label, min, max]) => (
          <label key={key}>
            {label}
            <Input
              type="number"
              min={min}
              max={max}
              defaultValue={options[key]}
              onBlur={(e) => {
                if (!e.target.value) e.target.value = String(options[key]);
              }}
              onChange={(e) => {
                if (e.target.value) setOptions({ ...options, [key]: Number(e.target.value) });
              }}
            />
          </label>
        ))}
      </div>
      <div className={styles.line}>
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            setError('');
            setTick(0);
            setPlaying(false);
            try {
              const routes = dayRoutes(report);
              if (!routes.length)
                throw Error('No connected round trips. Check entrances and contacts first.');
              setRun({ source: report, result: simulateDay(routes, options), options, routes });
            } catch (e) {
              setRun(undefined);
              setError(message(e));
            }
          }}
        >
          Run simulation
        </button>
        {day && run && (
          <>
            <button
              type="button"
              onClick={() => {
                if (tick === last) setTick(0);
                setPlaying(tick === last || !playing);
              }}
            >
              {playing && tick < last ? 'Pause' : 'Play day'}
            </button>
            <button
              type="button"
              disabled={tick >= last}
              onClick={() => {
                setPlaying(false);
                setTick(tick + 1);
              }}
            >
              Next sample
            </button>
            <button type="button" onClick={() => setHeat(!heat)}>
              {heat ? 'Show queue points' : 'Show traffic'}
            </button>
            <button
              type="button"
              onClick={() => {
                const file = JSON.stringify(exportDay(run.routes, run.options));
                const link = document.createElement('a');
                link.href = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
                link.download = 'observatory-day.json';
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 30000);
              }}
            >
              Export routes
            </button>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {day && run && (
        <>
          <small>
            Export includes anonymous tile paths and settings.{' '}
            {run.routes.filter((r) => r.work).length} reachable workstations ·{' '}
            {run.routes.filter((r) => !r.work).length} break options.
          </small>
          {options !== run.options && (
            <p className={styles.notice}>Run again to use the new settings.</p>
          )}
          <div className={styles.metrics}>
            <span>
              <strong>
                {day.returned} / {run.options.people}
              </strong>
              Returned
            </span>
            <span>
              <strong>{day.visits}</strong>Visits
            </span>
            <span>
              <strong>{day.waits}</strong>Queue ticks
            </span>
            <span>
              <strong>{day.peak}</strong>Peak in transit or visiting
            </span>
          </div>
          <label>
            Tick {day.times[tick]} of {day.duration}
            <Input
              type="range"
              min={0}
              max={last}
              value={tick}
              onChange={(e) => {
                setPlaying(false);
                setTick(Number(e.target.value));
              }}
            />
          </label>
          <Plan assets={assets} tile={tile} map={report.floors[index].map} heat={new Map(values)}>
            {here.map((v) => {
              const [x, y] = v.tile.slice(prefix.length).split(',').map(Number);
              return (
                <circle
                  key={v.person}
                  cx={(x + 0.5) * tile}
                  cy={(y + 0.5) * tile}
                  r={tile * 0.44}
                  stroke="white"
                  strokeWidth={3}
                  fill="#0863ab"
                >
                  <title>{v.activity}</title>
                </circle>
              );
            })}
          </Plan>
          <p>
            {here.length} on this floor ·{' '}
            {[...new Set(here.map((v) => v.activity))].join(', ') || 'No visitors at this tick'}
          </p>
          <small>
            {heat ? 'Busiest tiles by occupied ticks' : 'Tiles delaying entry'} ·{' '}
            {values
              .slice(0, 4)
              .map(([p, v]) => '(' + p + ') × ' + v)
              .join(' · ') || 'None'}
            . Each departure waits for a conflict-free round trip. Only connected paths are
            simulated.
          </small>
        </>
      )}
    </div>
  );
}
