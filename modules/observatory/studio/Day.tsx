import { useEffect, useState, useMemo } from 'react';
import { Input } from '@/components/library/shadcn/input';
import { simulateDay, type DayOptions } from '../world-sim/day';
import { dayRoutes, exportDay } from './routes';
import { BuildingReview } from './BuildingReview';
import { shiftClock } from '../world-sim/shift';
import { floorReport, tileCounts } from './shiftReport';
import { message, Plan, Picker, type Model } from './ui';
import styles from './studio.module.css';

const fields = [
  ['people', 'Visitors', 1, 1000],
  ['visits', 'Rounds', 1, 8],
  ['interval', 'Arrival gap', 0, 60],
  ['stay', 'Stay', 1, 60],
  ['deadline', 'End tick', 1, 1000000],
] as const;
export function Day({ report, assets, index, locate }: Model) {
  const [options, setOptions] = useState<DayOptions>({
    people: 30,
    schedule: 'shift',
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
  const [heat, setHeat] = useState('movement');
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
  const layer =
    heat === 'movement' ? day?.movement : heat === 'queues' ? day?.queues : day?.traffic;
  const values = useMemo(() => (layer ? tileCounts(layer, index) : []), [layer, index]);
  const heatmap = useMemo(() => new Map(values), [values]);
  const stats = useMemo(
    () =>
      day && run ? floorReport(report, day, index, run.options.people, run.routes) : undefined,
    [day, run, index, report]
  );
  const tile = report.tile;
  return (
    <div className={styles.stack}>
      {!day && (
        <p>
          {options.schedule === 'shift'
            ? 'From 09:00 to 17:00, visitors make four desk trips and take morning, lunch and afternoon breaks where available. Lunch starts in four waves. Each stop lasts 30 seconds.'
            : 'Choose how often visitors alternate between work and breaks. Gaps and stays use simulation ticks.'}{' '}
          Each round trip starts at the entrance. No workflows run.
        </p>
      )}
      <div className={styles.line}>
        <Picker
          title="Schedule"
          value={options.schedule ?? 'custom'}
          options={[
            ['shift', 'Full day · 09:00–17:00'],
            ['custom', 'Custom rounds'],
          ]}
          onChange={(value) =>
            setOptions({ ...options, schedule: value === 'shift' ? 'shift' : 'custom' })
          }
        />
        {fields
          .filter(([key]) => key === 'people' || options.schedule === 'custom')
          .map(([key, label, min, max]) => (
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
      </div>
      {day && run && (
        <div className={styles.line}>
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
          <Picker
            title="Heatmap"
            value={heat}
            options={[
              ['movement', 'Movement'],
              ['queues', 'Queue points'],
              ['traffic', 'Occupancy'],
            ]}
            onChange={setHeat}
          />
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
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {day && run && (
        <>
          {options !== run.options && (
            <p className={styles.notice}>Run again to use the new settings.</p>
          )}
          <label>
            {run.options.schedule === 'shift'
              ? shiftClock(day.times[tick]) + ' · Quiet periods skipped'
              : 'Tick ' + day.times[tick] + ' of ' + day.duration}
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
          <Plan
            assets={assets}
            tile={tile}
            map={report.floors[index].map}
            heat={heatmap}
            heatUnit={
              heat === 'movement'
                ? 'entries'
                : heat === 'queues'
                  ? 'delayed attempts'
                  : 'occupied ticks'
            }
          >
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
            {heat === 'movement'
              ? 'Entries per tile'
              : heat === 'queues'
                ? 'Tiles delaying entry'
                : 'Occupied ticks per tile'}{' '}
            ·{' '}
            {values
              .slice(0, 4)
              .map(([p, v]) => '(' + p + ') × ' + v)
              .join(' · ') || 'None'}
            . Each departure waits for a conflict-free round trip. Only connected paths are
            simulated.
          </small>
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
              <strong>
                {day.visits && day.returned === run.options.people
                  ? Number((day.waits / day.visits).toFixed(1))
                  : '–'}
              </strong>
              {run.options.schedule === 'shift' ? 'Avg wait per visit (s)' : 'Avg wait (ticks)'}
            </span>
            <span>
              <strong>{day.peak}</strong>Peak on map
            </span>
          </div>

          <small>
            {day.waits.toLocaleString()} total queue ticks · Exports use anonymous routes. No
            workflows run. {run.routes.filter((r) => r.work).length} reachable workstations ·{' '}
            {run.routes.filter((r) => !r.work).length} break options.
          </small>

          {stats && (
            <BuildingReview name={report.floors[index].map.name} stats={stats} locate={locate} />
          )}
        </>
      )}
    </div>
  );
}
