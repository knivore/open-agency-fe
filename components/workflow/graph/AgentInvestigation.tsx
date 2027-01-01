'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowDown,
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  FlaskConical,
  GitBranch,
  Layers,
  ListChecks,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { cn } from '@/lib/utils';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import type { AgentHealthOverview, MainAgentRuntime } from '@/types/workflows';
import { DailyReviewStatus } from '../MainAgentOperations';
import type { Propose } from './AgentChangeRequest';

type Step = { title: string; icon: LucideIcon; status: string; content: ReactNode };
function Path({ steps, initial }: { steps: Step[]; initial: number }) {
  const [index, select] = useState(initial);
  return (
    <div className="space-y-4">
      <ol
        className="grid gap-1 rounded-xl border bg-muted/40 p-3 sm:grid-cols-3 sm:gap-0 sm:p-5"
        aria-label="Investigation steps"
      >
        {steps.map(({ title, icon: Icon, status }, i) => (
          <li className="flex min-w-0 flex-col items-center sm:flex-row" key={title}>
            <Button
              type="button"
              variant="outline"
              aria-pressed={i === index}
              onClick={() => select(i)}
              className={cn(
                'h-auto w-full min-w-0 flex-1 justify-start gap-3 rounded-xl border-border px-3 py-3 text-left whitespace-normal shadow-sm sm:flex-wrap sm:py-4',
                i === index && 'border-primary bg-primary/10 ring-2 ring-primary/20'
              )}
            >
              <span
                className={cn(
                  'grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground',
                  i === index && 'bg-primary text-primary-foreground'
                )}
              >
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">
                  {i + 1}. {title}
                </span>
                <span className="block text-xs leading-5 text-muted-foreground wrap-anywhere">
                  {status}
                </span>
              </span>
            </Button>
            {i < steps.length - 1 && (
              <>
                <ArrowRight
                  className="mx-2 hidden size-5 shrink-0 text-muted-foreground sm:block"
                  aria-hidden="true"
                />
                <ArrowDown
                  className="mt-1 size-4 text-muted-foreground sm:hidden"
                  aria-hidden="true"
                />
              </>
            )}
          </li>
        ))}
      </ol>
      <section
        aria-label={steps[index].title}
        className="space-y-3 rounded-xl border bg-background p-4 text-sm leading-6 text-muted-foreground"
      >
        {steps[index].content}
      </section>
    </div>
  );
}
function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(([label, value]) => (
        <div className="border-l-2 border-primary/25 pl-3" key={label}>
          <dt className="text-xs">{label}</dt>
          <dd className="font-medium text-foreground wrap-anywhere">{value ?? 'Unrecorded'}</dd>
        </div>
      ))}
    </dl>
  );
}
const readable = (s?: string | null) => s?.replaceAll('_', ' ');
type Props = { data: AgentHealthOverview; propose: Propose };
export function DecisionPicker({
  data,
  selected,
  select,
}: {
  data: AgentHealthOverview;
  selected: string;
  select: (id: string) => void;
}) {
  const traces = data.decisions ?? [];
  const current = selected ? traces.find((item) => item.id === selected) : traces[0];
  if (!traces.length) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-semibold">Your recent decisions</h3>
        <p className="text-xs text-muted-foreground">
          Up to 24 records · {Math.round(data.lookback_seconds / 3600)} hours · No message text or
          tool inputs
        </p>
      </div>
      <div className="min-w-0 max-w-full">
        <NativeSelect
          aria-label="Choose decision"
          value={selected}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Follow latest</option>
          {!current && <option value={selected}>Record expired</option>}
          {traces.map((trace, i) => (
            <option key={trace.id} value={trace.id}>
              {i + 1} · {formatRunDateTime(trace.at)} ·{' '}
              {readable(trace.route?.mode) ?? readable(trace.events.at(-1)?.kind) ?? 'Activity'}
            </option>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}

export function Decisions({
  data,
  inspect,
  propose,
  selected,
}: Props & { inspect: (id: string) => void; selected: string }) {
  const traces = data.decisions ?? [];
  const current = selected ? traces.find((item) => item.id === selected) : traces[0];
  if (!data.enabled || !data.monitor_self)
    return (
      <p className="rounded-xl border p-5">
        Self-review is off. Check monitoring in the Self-review node.
      </p>
    );
  if (!traces.length)
    return (
      <div className="space-y-2 rounded-xl border p-6 text-sm">
        <GitBranch aria-hidden="true" className="size-7 text-primary" />
        <h3 className="text-base font-semibold">No decisions recorded yet</h3>
        <p className="text-muted-foreground">
          Your routing, tool and approval events appear after a monitor scan. Try a question in chat
          or use Improve to run the built-in checks.
        </p>
        <Button variant="outline" asChild>
          <Link href="/assistant">
            Open conversations <ArrowUpRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    );
  const route = current?.route;
  const events = current?.events ?? [];
  const issues = events.filter((e) => e.kind.endsWith('_failed')).length;
  return (
    <div className="space-y-4">
      <h3 className="text-base font-semibold">Decision details</h3>
      {!current ? (
        <p>This record has left the monitoring window. Choose another decision.</p>
      ) : (
        <>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Timer aria-hidden="true" className="size-4" />
            {formatRunDateTime(current.at)}
            {route?.shadow && (
              <span className="rounded-md bg-muted px-2 py-1 font-medium text-foreground">
                Shadow prediction · advisory only
              </span>
            )}
          </p>
          <Path
            key={current.id}
            initial={issues || !route ? 2 : 0}
            steps={[
              {
                title: 'Routing',
                icon: GitBranch,
                status: readable(route?.mode) ?? 'Unrecorded',
                content: route ? (
                  <Facts
                    rows={[
                      ['Routing reason', readable(route.reason)],
                      ['Context requested', readable(route.scope)],
                      ['Recent turns', route.turns],
                      ['Complexity', readable(route.complexity)],
                      [
                        'Router confidence',
                        route.confidence == null ? null : Math.round(route.confidence * 100) + '%',
                      ],
                      [
                        'Router latency',
                        route.latency_ms == null ? null : Math.round(route.latency_ms) + ' ms',
                      ],
                      [
                        'Route source',
                        route.fallback ? 'Fallback' : route.cached ? 'Cached route' : 'Router',
                      ],
                    ]}
                  />
                ) : (
                  <p>
                    No router record for this activity. Only events with a shared turn ID are
                    linked.
                  </p>
                ),
              },
              {
                title: 'Tool selection',
                icon: Layers,
                status: route?.selected == null ? 'Unrecorded' : route.selected + ' predicted',
                content: (
                  <>
                    <Facts
                      rows={[
                        ['Available before routing', route?.available],
                        ['Predicted tools', route?.selected],
                        ['Available to executor', route?.executor],
                      ]}
                    />
                    <p>Predicted groups · {route?.groups.join(', ') || 'None recorded'}</p>
                    <p>
                      The executor can have a different tool set. See Activity for actual calls and
                      approval events.
                    </p>
                  </>
                ),
              },
              {
                title: 'Activity',
                icon: ListChecks,
                status: issues
                  ? issues + (issues === 1 ? ' failure' : ' failures')
                  : current.count + (current.count === 1 ? ' receipt' : ' receipts'),
                content: (
                  <>
                    {!events.length && <p>No receipts linked to this route yet.</p>}
                    {current.count > events.length && (
                      <p>
                        Newest {events.length} of {current.count} receipts
                      </p>
                    )}
                    <ol className="divide-y divide-border">
                      {events.map((event, i) => {
                        const tool = data.tools.find((t) => t.id === event.tool_id);
                        return (
                          <li key={i} className="flex flex-wrap items-center gap-x-3 py-2">
                            <span
                              className={cn(
                                'font-medium text-foreground capitalize',
                                event.kind.endsWith('_failed') && 'text-destructive'
                              )}
                            >
                              {readable(event.kind)}
                            </span>
                            <time className="text-xs" dateTime={event.at}>
                              {formatRunDateTime(event.at)}
                            </time>
                            {event.tokens != null && (
                              <span className="text-xs">
                                {event.tokens.toLocaleString()} tokens
                              </span>
                            )}
                            {event.latency_ms != null && (
                              <span className="text-xs">{Math.round(event.latency_ms)} ms</span>
                            )}
                            {tool && (
                              <Button
                                type="button"
                                variant="link"
                                className="h-auto px-0 whitespace-normal"
                                onClick={() => inspect(tool.id)}
                              >
                                Inspect {tool.name}
                              </Button>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                    <p>
                      A completed call confirms execution. Check the answer against the original
                      request before judging its quality.
                    </p>
                  </>
                ),
              },
            ]}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              propose({
                kind: 'Agent',
                name: 'Decision ' + current.id,
                goal: [
                  'Investigate the decision recorded at ' + current.at + '.',
                  route
                    ? (route.shadow ? 'Shadow prediction' : 'Router choice') +
                      ' · ' +
                      readable(route.mode) +
                      ' · ' +
                      (route.reason ?? 'reason unrecorded')
                    : 'No router record.',
                  'Recorded activity · ' +
                    (events
                      .slice(-6)
                      .map((event) => [event.kind, event.tool_id].filter(Boolean).join(' '))
                      .join(', ') || 'No linked receipts'),
                ].join('\n'),
                test: 'Reproduce the case with synthetic inputs and compare the route, permissions and final answer.',
              })
            }
          >
            <Sparkles aria-hidden="true" />
            Propose change
          </Button>
        </>
      )}
    </div>
  );
}

export function Improvements({
  data,
  owner,
  runtime,
  propose,
  run,
  busy,
}: Props & { owner: string; runtime: MainAgentRuntime; run: () => void; busy: boolean }) {
  const checks = data.checks ?? [];
  const failures = checks.filter((check) => !check.passed);
  return (
    <Path
      initial={1}
      steps={[
        {
          title: 'Learn',
          icon: SearchCheck,
          status: runtime.daily_learning_enabled
            ? 'Nightly · ' + runtime.review_time
            : 'Nightly review off',
          content: (
            <>
              <h3 className="font-semibold text-foreground">Review suggestions</h3>
              <p>
                {runtime.daily_learning_enabled
                  ? 'When idle at ' +
                    runtime.review_time +
                    ' (' +
                    runtime.timezone +
                    '), the reviewer looks for corrections and recurring problems in authorized activity.'
                  : 'Nightly learning is disabled. Previous suggestions can still be reviewed.'}
              </p>
              <DailyReviewStatus ownerId={owner} propose={propose} />
              <Button variant="link" className="px-0" asChild>
                <Link href="/operations/memory">
                  All reviews <ArrowUpRight aria-hidden="true" />
                </Link>
              </Button>
            </>
          ),
        },
        {
          title: 'Test',
          icon: FlaskConical,
          status: checks.length
            ? checks.length - failures.length + ' of ' + checks.length + ' passed'
            : 'No checks reported',
          content: (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-foreground">Behavior checks</h3>
                  <p>
                    Fixed examples exercise routing and policy code without live model or tool
                    calls.
                  </p>
                </div>
                <Button type="button" disabled={busy} onClick={run}>
                  <FlaskConical aria-hidden="true" />
                  {busy ? 'Checking…' : 'Run checks'}
                </Button>
              </div>
              <p role="status" className="text-xs">
                {data.scheduled_checks?.length && data.checked_at
                  ? 'Last automatic scan · ' + formatRunDateTime(data.checked_at)
                  : 'No automatic check recorded. Requires an active monitor and self-review.'}
              </p>
              <ul className="grid gap-3 md:grid-cols-2">
                {checks.map((check) => {
                  const last = data.scheduled_checks?.find((row) => row.id === check.id);
                  const Icon = check.passed ? CheckCircle2 : CircleAlert;
                  return (
                    <li key={check.id} className="flex flex-col rounded-xl border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <h4 className="font-medium text-foreground">{check.title}</h4>
                        <span
                          className={cn(
                            'flex items-center gap-1 text-xs font-semibold',
                            check.passed ? 'text-teal-800 dark:text-teal-300' : 'text-destructive'
                          )}
                        >
                          <Icon aria-hidden="true" className="size-4" />
                          {check.passed ? 'Passed' : 'Failed'}
                        </span>
                      </div>
                      <p className="grow py-1">{check.expectation}</p>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                        {last && (
                          <span className={cn(!last.passed && 'font-medium text-destructive')}>
                            Last scan {last.passed ? 'passed' : 'failed'}
                          </span>
                        )}
                        <Button
                          type="button"
                          variant="link"
                          className="h-auto px-0 text-xs"
                          onClick={() =>
                            propose({ kind: 'Code', name: check.title, test: check.expectation })
                          }
                        >
                          Propose change
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          ),
        },
        {
          title: 'Review',
          icon: ShieldCheck,
          status: 'Human approval',
          content: (
            <>
              <h3 className="font-semibold text-foreground">Compare before adoption</h3>
              <p>
                Use a skill draft to compare a new example and a separate holdout. Workflow
                proposals go through their configured review and approval process. For code or
                tools, request a patch and test evidence in a review chat.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link href="/persona">
                    Evaluate skills <ArrowUpRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/operations/main-agent-monitor">
                    Workflow reviews <ArrowUpRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button type="button" onClick={() => propose({ kind: 'Code', name: 'Main Agent' })}>
                  Propose change
                </Button>
              </div>
            </>
          ),
        },
      ]}
    />
  );
}
