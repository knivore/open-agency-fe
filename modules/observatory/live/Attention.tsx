import { ArrowUpRight, CircleAlert, Pause, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import type { Work } from './activity';
import { WorkLink } from './WorkLink';
import { workPath } from './workPath';
import styles from './Attention.module.css';

type Props = {
  work: Work[];
  recent: Work[];
  delayed?: boolean;
  inspect: (key: string, id?: string) => void;
  name: (id: string) => string;
};
const waits = new Map([
  ['waiting for input', 'Input needed'],
  ['paused', 'Paused'],
  ['waiting for event', 'Waiting for event'],
  ['blocked', 'Blocked'],
]);

export function Attention({ work, recent, delayed, inspect, name }: Props) {
  // One run can have several decisions. Only the explicit requests should
  // appear, while a run awaiting a decision without an ID still needs a link.
  const rows = [
    ...work.filter((w) => w.approval),
    ...work.filter((w) => !w.approval && !w.reviewId && waits.has(w.status)),
    ...recent.filter((w) => w.status === 'failed' && !work.some((a) => a.runId === w.runId)),
  ];
  if (!rows.length) return null;
  return (
    <details className={styles.list} open>
      <summary>Needs attention ({rows.length})</summary>
      {delayed && <p>Last known status. Waiting for fresh updates.</p>}
      <ul>
        {rows.map((w) => {
          const failed = w.status === 'failed';
          const Icon = w.approval ? ShieldCheck : failed ? CircleAlert : Pause;
          const reason = w.approval
            ? 'Approval needed'
            : failed
              ? 'Recent failure'
              : waits.get(w.status);
          const label = w.approval ? 'Review' : 'View run';
          const href = workPath(w);
          return (
            <li key={w.key}>
              <Button
                variant="ghost"
                type="button"
                disabled={delayed}
                onClick={() => inspect(w.key, w.agentId)}
              >
                <Icon aria-hidden />
                <span>
                  <small>
                    {reason}
                    {w.agentId && ' · ' + name(w.agentId)}
                  </small>
                  <strong>{w.title}</strong>
                </span>
              </Button>
              {!delayed && href && (
                <WorkLink href={href} aria-label={label + ' · ' + w.title}>
                  {label}
                  <ArrowUpRight aria-hidden />
                </WorkLink>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
