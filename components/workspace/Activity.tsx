import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ArrowUpRight } from 'lucide-react';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { AgentRun } from '@/types/runtime';
import { hour, ranges, initialRange, runStart, timeline } from './dashboard';
import styles from './workspace.module.css';

const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  weekday: 'short',
  year: 'numeric',
  timeZoneName: 'short',
});
const status = (run: AgentRun) => run.status[0].toUpperCase() + run.status.slice(1).replaceAll('_', ' ');
const runPath = (run: AgentRun) => '/runs/' + encodeURIComponent(run.id);

export function Activity({
  runs,
  now,
  name,
  online,
  loaded,
}: {
  runs: AgentRun[];
  now: number;
  name: (id: string) => string;
  online: boolean;
  loaded: boolean;
}) {
  const [selected, setSelected] = useState<number>();
  const hours = selected ?? initialRange(runs, now);
  const rows = timeline(runs, now, hours);
  return (
    <>
      <div className={styles.chartHead}>
        <h2>
          <Link href="/runs">Workflow activity</Link>
        </h2>
        <span className={styles.live} data-live={online}>
          {online ? 'Live' : loaded ? 'Paused' : 'Loading'}
        </span>
        <div className={styles.range}>
          <NativeSelect
            value={hours}
            aria-label="Activity time range"
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {ranges.map((h) => (
              <option value={h} key={h}>
                Last {h > 24 ? h / 24 + ' days' : h + ' hours'}
              </option>
            ))}
          </NativeSelect>
          <ChevronDown size={18} aria-hidden />
        </div>
      </div>
      {rows.length ? (
        <div className={styles.chart}>
          <div className={styles.axis}>
            {Array.from({ length: 6 }, (_, i) => {
              const t = now - ((6 - i) * hours * hour) / 6;
              return (
                <span key={i} style={{ left: (i * 100) / 6 + '%' }}>
                  {hours <= 24 ? clock.format(t) : shortDate.format(t)}
                </span>
              );
            })}
            <strong>Now</strong>
          </div>
          <div className={styles.tracks}>
            {rows.map(([id, segments]) => (
              <div className={styles.track} key={id}>
                <Link href={'/workflows/' + encodeURIComponent(id)} title={name(id)}>
                  {name(id)}
                </Link>
                <div>
                  {segments
                    .slice()
                    .reverse()
                    .map(({ run, left, width }) => {
                      const label =
                        name(id) +
                        ' · ' +
                        status(run) +
                        ' · ' +
                        new Date(runStart(run)).toLocaleString();
                      return (
                        <Link
                          key={run.id}
                          href={runPath(run)}
                          aria-label={label}
                          data-status={run.status}
                          title={label}
                          style={{ left: 'min(' + left + '%, calc(100% - 6px))', width: width + '%' }}
                        />
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className={styles.noRuns}>
          {loaded ? (
            <>
              <strong>{runs.length ? 'No runs in this time range' : 'No workflow runs yet'}</strong>
              <Link href={runs.length ? '/runs' : '/workflows'}>
                {runs.length ? 'View all runs' : 'Open workflows'} <ArrowUpRight size={16} />
              </Link>
            </>
          ) : (
            'Checking run history…'
          )}
        </div>
      )}
      {runs.length > 0 && (
        <div className={styles.latest}>
          <h3>
            <Link href="/runs">Latest runs</Link>
          </h3>
          <table>
            <thead>
              <tr>
                <th>Workflow</th>
                <th>Status</th>
                <th>Started</th>
              </tr>
            </thead>
            <tbody>
              {runs.slice(0, 3).map((run) => {
                const t = runStart(run);
                return (
                  <tr key={run.id}>
                    <td>
                      <Link href={runPath(run)} title={name(run.workflowId!)}>
                        {name(run.workflowId!)}
                      </Link>
                    </td>
                    <td data-status={run.status}>{status(run)}</td>
                    <td>
                      <time dateTime={new Date(t).toISOString()} title={new Date(t).toLocaleString()}>
                        {clock.format(t)}
                        <span>, {fullDate.format(t)}</span>
                      </time>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
