'use client';

import { useId } from 'react';
import { Moon } from 'lucide-react';
import { FormField } from '@/components/app-shell/FormSection';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import { NativeSelect } from '@/components/library/shadcn/select';
import { formatRunDateTime } from '@/lib/workflows/runFormatting';
import type { TrialPolicy, TrialReport } from '@/types/workflows';

const gib = (bytes: number) => (bytes / 1024 ** 3).toFixed(1) + ' GiB';
const hour = (n: number) => String(n % 24).padStart(2, '0') + ':00';
const states: Record<string, string> = {
  waiting: 'Waiting for idle time',
  checking: 'Checking models',
  downloading: 'Downloading a candidate',
  comparing: 'Benchmark running',
  completed: 'Comparison complete',
  no_candidate: 'No untested model fits the current settings.',
  failed: 'Trial stopped. Check the runner and required capabilities.',
  interrupted: 'Endpoint trial paused. No more paid attempts this night.',
};
const cases: Record<string, string> = {
  weather: 'Weather tool',
  follow_up: 'Follow-up',
  arithmetic: 'Arithmetic',
  code: 'Code',
  approval: 'Wait for approval',
  missing_check: 'Missing input',
  valid_case: 'Valid patch',
  boundary: 'Boundary case',
  unsupported_claim: 'Unsupported claim',
  index: 'Indexing',
  mutation: 'Mutation',
  regression: 'Regression',
  source: 'Source selection',
  abstain: 'Missing evidence',
  recency: 'Latest revision',
  color: 'Color',
  contrast: 'Contrast',
  uniform: 'Uniformity',
  calendar: 'Calendar',
  translation: 'Translation',
  travel: 'Travel',
};

export function Evidence({ last }: { last: NonNullable<TrialReport['last']> }) {
  const { baseline, candidate, verdict, repeats } = last;
  return (
    <div className="space-y-2 rounded-lg border bg-background p-3 text-xs">
      <p className="font-medium text-sm">
        {verdict === 'recommend' ? 'Upgrade suggested' : 'Keep the current model'}
      </p>
      <p>
        {candidate.name} vs {baseline.name}
      </p>
      <table className="w-full text-right tabular-nums">
        <thead>
          <tr>
            <th className="text-left">Last test</th>
            <th>Current</th>
            <th>Candidate</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th className="py-1 text-left">Passed</th>
            <td>
              {baseline.passes}/{baseline.total}
            </td>
            <td>
              {candidate.passes}/{candidate.total}
            </td>
          </tr>
          <tr>
            <th className="text-left font-normal">Median</th>
            <td>{baseline.median_ms} ms</td>
            <td>{candidate.median_ms} ms</td>
          </tr>
          {Object.entries(baseline.scores).map(([key, score]) => (
            <tr key={key} className="border-t">
              <th className="py-1 text-left font-normal">{cases[key] ?? key}</th>
              <td>
                {score}/{repeats}
              </td>
              <td>
                {candidate.scores[key]}/{repeats}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-muted-foreground">
        {formatRunDateTime(last.at)} · {last.suite} ·{' '}
        {last.ollama === 'endpoint'
          ? 'Endpoint round trip'
          : 'Ollama ' + last.ollama + ' · Excludes load time'}
      </p>
      {last.review && (
        <p className="font-medium">
          {last.review === 'accept'
            ? 'Independent reviewer agreed. Human approval required.'
            : last.review === 'reject'
              ? 'Independent reviewer rejected the upgrade.'
              : 'Independent review unavailable. Review manually.'}
        </p>
      )}
      <p>
        Review the results before changing the assignment. These checks cover a limited set of
        tasks.
      </p>
    </div>
  );
}

type Props = {
  supervised?: boolean;
  report: TrialReport;
  policy: TrialPolicy;
  onChange: (value: TrialPolicy) => void;
  localOnly: boolean;
  editable: boolean;
  busy: boolean;
  monitored: boolean;
  nightly: boolean;
};

export function UpgradeTrials({
  supervised = true,
  report,
  policy,
  onChange,
  localOnly,
  editable,
  busy,
  monitored,
  nightly,
}: Props) {
  const id = useId();
  const external = !localOnly && policy.public;
  const { start, hours, budget_gib, candidate } = policy;
  const enabled = supervised && policy.enabled;
  const options = report.candidates.filter((item) => item.source === 'installed' || external);
  const schedule = hour(start) + '–' + hour(start + hours) + ' · ' + report.timezone;
  const selected = options.find((c) => c.name === candidate);
  const needsAllowance =
    selected?.source === 'hub' && selected.size > budget_gib * 1024 ** 3 - report.spent;
  function picker(
    key: 'start' | 'hours' | 'max_gib' | 'budget_gib',
    label: string,
    values: number[],
    format: (n: number) => string
  ) {
    // Preserve custom limits set by administrators through the API.
    const choices = [...new Set([...values, policy[key]])].sort((a, b) => a - b);
    return (
      <FormField label={label} htmlFor={id + key}>
        <NativeSelect
          id={id + key}
          disabled={busy}
          value={policy[key]}
          onChange={(e) => onChange({ ...policy, [key]: Number(e.target.value) })}
        >
          {choices.map((n) => (
            <option key={n} value={n}>
              {format(n)}
            </option>
          ))}
        </NativeSelect>
      </FormField>
    );
  }
  return (
    <section className="space-y-3 rounded-xl border bg-muted/30 p-3">
      <h4 className="flex items-center gap-2 font-medium">
        <Moon aria-hidden="true" className="size-4" />
        Model upgrades
      </h4>
      <div className="space-y-1 text-xs">
        <p>
          {report.baseline
            ? 'Local comparison baseline · ' + report.baseline
            : 'Local trials use the runner of each eligible assignment.'}
        </p>
        {report.baseline && (
          <p>
            {report.capacity
              ? 'Estimated weight limit · ' + gib(report.capacity)
              : 'Runner memory unknown. Trials paused.'}
          </p>
        )}
        <p>One candidate per idle night. Switching models always requires your decision.</p>
      </div>
      {report.last && <Evidence last={report.last} />}
      {editable ? (
        <div>
          <label className="flex min-h-10 items-center gap-2">
            <Checkbox
              aria-label="Search Hugging Face"
              checked={external}
              disabled={busy || localOnly}
              onCheckedChange={(v) =>
                onChange({ ...policy, public: v === true, budget_gib: v === true ? budget_gib : 0 })
              }
            />
            Search Hugging Face
          </label>
          <p className="text-xs text-muted-foreground">
            {localOnly
              ? 'Local only allows installed models.'
              : 'Checks public model listings from Qwen, unsloth and bartowski. No conversation data is sent.'}
          </p>
          <label className="flex min-h-10 items-center gap-2">
            <Checkbox
              aria-label="Benchmark overnight"
              checked={enabled}
              disabled={busy || !supervised}
              onCheckedChange={(v) =>
                onChange({
                  ...policy,
                  enabled: v === true,
                  budget_gib: v === true ? budget_gib : 0,
                })
              }
            />
            Benchmark overnight
          </label>
        </div>
      ) : (
        <p>
          {external ? 'Public and installed models' : 'Installed models only'} ·{' '}
          {enabled ? schedule : 'Trials off'}
        </p>
      )}
      {enabled && (
        <p role="status" className="text-xs font-medium">
          {!monitored
            ? 'Enable workflow monitoring to run trials.'
            : (states[report.status] ?? report.status)}
        </p>
      )}
      {external && !nightly && (
        <p className="text-xs">
          Nightly catalog checks are off. Use Check now to find new releases.
        </p>
      )}
      {editable && enabled && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {picker(
              'start',
              'Start hour',
              Array.from({ length: 24 }, (_, i) => i),
              hour
            )}
            {picker('hours', 'Duration', [1, 2, 3, 4, 5, 6, 7, 8], (n) => n + ' h')}
          </div>
          <p className="text-xs text-muted-foreground">{schedule} · Pauses for active work.</p>
          <FormField label="Candidate" htmlFor={id + 'candidate'}>
            <NativeSelect
              id={id + 'candidate'}
              disabled={busy}
              value={candidate}
              onChange={(e) => onChange({ ...policy, candidate: e.target.value })}
            >
              <option value="auto">Automatic selection</option>
              {candidate !== 'auto' && !options.some((c) => c.name === candidate) && (
                <option value={candidate}>{candidate} · unavailable</option>
              )}
              {options.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                  {c.source === 'hub' ? ' · download' : ''}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          {needsAllowance && (
            <p role="status" className="text-xs">
              This candidate exceeds the remaining allowance. Choose an installed model or adjust
              the limit below.
            </p>
          )}
          {candidate !== 'auto' && !selected && (
            <p className="text-xs">
              This model is missing from the shortlist. Refresh the list or choose another model.
            </p>
          )}
        </>
      )}
      {editable &&
        (enabled || external) &&
        picker(
          'max_gib',
          'Maximum model size',
          [2, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 256],
          (n) => n + ' GiB'
        )}
      {external && enabled && (
        <>
          {editable &&
            picker('budget_gib', 'Total download allowance', [0, 8, 16, 32, 64, 128, 256], (n) =>
              n ? n + ' GiB' : 'No downloads'
            )}
          <p className="text-xs">
            {budget_gib
              ? gib(report.spent) +
                ' reserved of ' +
                budget_gib +
                ' GiB. Allows third-party weights. Failed attempts count and the limit carries over each night.'
              : 'Only installed models can run. Public listings are for review.'}
          </p>
        </>
      )}
      {report.error && (
        <p className="text-xs" role="alert">
          {report.error === 'baseline'
            ? 'Current model missing from Ollama.'
            : 'Some model listings could not be checked.'}
        </p>
      )}
      {(enabled || external) && (
        <details className="text-xs">
          <summary className="cursor-pointer py-2 font-medium">
            Shortlist ({options.length})
          </summary>
          <p className="text-muted-foreground">
            {report.checked
              ? 'Checked ' + formatRunDateTime(report.checked)
              : 'Save and use Check now to refresh the list.'}{' '}
            Size is an estimate. Trials also check tool support.
          </p>
          {options.map((c) => (
            <div key={c.name} className="border-t py-2">
              {c.repo ? (
                <a
                  href={'https://huggingface.co/' + c.repo}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  {c.repo}
                </a>
              ) : (
                <p>{c.name}</p>
              )}
              <p className="text-muted-foreground">
                {gib(c.size)} · {c.source === 'installed' ? 'Installed' : 'Q4_K_M · ' + c.license}
              </p>
            </div>
          ))}
        </details>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer py-2 font-medium">How recommendations work</summary>
        JARVIS repeats five synthetic tasks three times on both models. A candidate must pass all 15
        checks. It must improve accuracy within 25% of the current response time, or match perfect
        accuracy at least 15% faster.
      </details>
    </section>
  );
}
