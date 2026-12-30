import { useState } from 'react';
import { Shield } from 'lucide-react';
import type {
  DailySummaryRunPayload,
  DailySummaryBackfillPayload,
  DailySummaryRunResult,
  DailySummaryBackfillResult,
} from '@/types/memory';
import { memoriesApi } from '@/lib/api/backend/memory';
import { appFeedback } from '@/lib/appFeedback';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { FormField } from '@/components/app-shell/FormSection';
import { Input } from '@/components/library/shadcn/input';
import { Button } from '@/components/library/shadcn/button';
import { Badge } from '@/components/library/shadcn/badge';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/library/shadcn/table';
import { DetailField } from '../memory/MemoryDetailSheet';

export function DailySummaryAdminPanel({
  isAdmin,
  onCompleted,
}: {
  isAdmin: boolean;
  onCompleted: () => Promise<void> | void;
}) {
  const [runPayload, setRunPayload] = useState<DailySummaryRunPayload>({
    target_date: '',
    timezone: '',
    conversation_id: '',
    dry_run: false,
  });
  const [backfillPayload, setBackfillPayload] = useState<DailySummaryBackfillPayload>({
    start_date: '',
    end_date: '',
    timezone: '',
    conversation_id: '',
    dry_run: true,
  });
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<DailySummaryRunResult | null>(null);
  const [backfillResult, setBackfillResult] = useState<DailySummaryBackfillResult | null>(null);

  if (!isAdmin) {
    return null;
  }

  const runSingle = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      const result = await memoriesApi.runDailySummaries({
        target_date: runPayload.target_date || undefined,
        timezone: runPayload.timezone || undefined,
        conversation_id: runPayload.conversation_id || undefined,
        dry_run: runPayload.dry_run,
      });
      setRunResult(result);
      setBackfillResult(null);
      await onCompleted();
      appFeedback.success(
        `Daily summary run finished with status ${result.status}. Created ${result.created ?? 0}, skipped ${result.skipped ?? 0}.`
      );
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : 'Failed to run daily summary.');
    } finally {
      setIsPending(false);
    }
  };

  const runBackfill = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      const result = await memoriesApi.backfillDailySummaries({
        ...backfillPayload,
        timezone: backfillPayload.timezone || undefined,
        conversation_id: backfillPayload.conversation_id || undefined,
      });
      setBackfillResult(result);
      setRunResult(null);
      await onCompleted();
      appFeedback.success(
        `Backfill finished with status ${result.status}. Processed ${result.processed}, created ${result.created}.`
      );
    } catch (runError) {
      setError(
        runError instanceof Error ? runError.message : 'Failed to backfill daily summaries.'
      );
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Card className="border-amber-200 bg-amber-50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Shield className="h-5 w-5" />
          Daily summary admin actions
        </CardTitle>
        <CardDescription>
          Operational controls for running or backfilling durable `daily_summary` records. Backend
          admin access is still enforced.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Run one summary window</p>
            <p className="text-xs text-slate-600">
              Use this for one target day or one known conversation.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <FormField label="Target date" htmlFor="summary-run-date">
              <Input
                id="summary-run-date"
                type="date"
                value={runPayload.target_date ?? ''}
                onChange={(event) =>
                  setRunPayload((current) => ({ ...current, target_date: event.target.value }))
                }
                disabled={isPending}
              />
            </FormField>
            <FormField label="Timezone" htmlFor="summary-run-timezone">
              <Input
                id="summary-run-timezone"
                value={runPayload.timezone ?? ''}
                onChange={(event) =>
                  setRunPayload((current) => ({ ...current, timezone: event.target.value }))
                }
                disabled={isPending}
                placeholder="Asia/Singapore"
              />
            </FormField>
            <FormField
              label="Conversation ID"
              htmlFor="summary-run-conversation"
              className="md:col-span-2"
            >
              <Input
                id="summary-run-conversation"
                value={runPayload.conversation_id ?? ''}
                onChange={(event) =>
                  setRunPayload((current) => ({ ...current, conversation_id: event.target.value }))
                }
                disabled={isPending}
                placeholder="Optional narrow target"
              />
            </FormField>
          </div>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <Input
              type="checkbox"
              checked={Boolean(runPayload.dry_run)}
              onChange={(event) =>
                setRunPayload((current) => ({ ...current, dry_run: event.target.checked }))
              }
              disabled={isPending}
            />
            Dry run only
          </label>
          <Button type="button" variant="outline" disabled={isPending} onClick={runSingle}>
            {isPending ? 'Running...' : 'Run daily summary'}
          </Button>
        </div>

        <div className="space-y-3 border-t border-amber-200 pt-4">
          <div>
            <p className="text-sm font-medium text-slate-900">Backfill summary range</p>
            <p className="text-xs text-slate-600">
              Use a narrow range first to confirm duplicate suppression and row quality.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <FormField label="Start date" htmlFor="summary-backfill-start">
              <Input
                id="summary-backfill-start"
                type="date"
                value={backfillPayload.start_date}
                onChange={(event) =>
                  setBackfillPayload((current) => ({ ...current, start_date: event.target.value }))
                }
                disabled={isPending}
              />
            </FormField>
            <FormField label="End date" htmlFor="summary-backfill-end">
              <Input
                id="summary-backfill-end"
                type="date"
                value={backfillPayload.end_date}
                onChange={(event) =>
                  setBackfillPayload((current) => ({ ...current, end_date: event.target.value }))
                }
                disabled={isPending}
              />
            </FormField>
            <FormField label="Timezone" htmlFor="summary-backfill-timezone">
              <Input
                id="summary-backfill-timezone"
                value={backfillPayload.timezone ?? ''}
                onChange={(event) =>
                  setBackfillPayload((current) => ({ ...current, timezone: event.target.value }))
                }
                disabled={isPending}
                placeholder="Asia/Singapore"
              />
            </FormField>
            <FormField label="Conversation ID" htmlFor="summary-backfill-conversation">
              <Input
                id="summary-backfill-conversation"
                value={backfillPayload.conversation_id ?? ''}
                onChange={(event) =>
                  setBackfillPayload((current) => ({
                    ...current,
                    conversation_id: event.target.value,
                  }))
                }
                disabled={isPending}
                placeholder="Optional narrow target"
              />
            </FormField>
          </div>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <Input
              type="checkbox"
              checked={Boolean(backfillPayload.dry_run)}
              onChange={(event) =>
                setBackfillPayload((current) => ({ ...current, dry_run: event.target.checked }))
              }
              disabled={isPending}
            />
            Dry run only
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={isPending || !backfillPayload.start_date || !backfillPayload.end_date}
            onClick={runBackfill}
          >
            {isPending ? 'Backfilling...' : 'Backfill daily summaries'}
          </Button>
        </div>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {runResult ? (
          <DailySummaryRunResultPanel result={runResult} dryRun={Boolean(runPayload.dry_run)} />
        ) : null}
        {backfillResult ? (
          <DailySummaryBackfillResultPanel
            result={backfillResult}
            dryRun={Boolean(backfillPayload.dry_run)}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function DailySummaryRunResultPanel({
  result,
  dryRun,
}: {
  result: DailySummaryRunResult;
  dryRun: boolean;
}) {
  return (
    <div className="rounded-md border border-amber-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={dryRun ? 'outline' : 'successful'}>
          {dryRun ? 'Dry run' : 'Persisted'}
        </Badge>
        <Badge variant="secondary">{result.status}</Badge>
        <Badge variant="outline">{result.processed ?? 0} processed</Badge>
        <Badge variant="successful">{result.created ?? 0} created</Badge>
        <Badge variant="outline">{result.skipped ?? 0} skipped</Badge>
        {result.failed ? <Badge variant="destructive">{result.failed} failed</Badge> : null}
      </div>
      <div className="mt-3 grid gap-2 text-sm text-neutral-700 md:grid-cols-3">
        <DetailField label="Target date" value={result.target_date || '—'} />
        <DetailField label="Timezone" value={result.timezone || '—'} />
        <DetailField
          label="Eligible conversations"
          value={result.eligible_conversation_ids?.length ?? 0}
        />
      </div>
      {result.failures?.length ? (
        <pre className="mt-3 max-h-40 overflow-auto rounded-md border border-neutral-200 bg-neutral-950 p-3 text-xs text-neutral-100">
          {JSON.stringify(result.failures, null, 2)}
        </pre>
      ) : null}
    </div>
  );
}

function DailySummaryBackfillResultPanel({
  result,
  dryRun,
}: {
  result: DailySummaryBackfillResult;
  dryRun: boolean;
}) {
  return (
    <div className="space-y-3 rounded-md border border-amber-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={dryRun ? 'outline' : 'successful'}>
          {dryRun ? 'Dry run' : 'Persisted'}
        </Badge>
        <Badge variant="secondary">{result.status}</Badge>
        <Badge variant="outline">{result.processed} processed</Badge>
        <Badge variant="successful">{result.created} created</Badge>
        <Badge variant="outline">{result.skipped} skipped</Badge>
        {result.failed ? <Badge variant="destructive">{result.failed} failed</Badge> : null}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Processed</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Skipped</TableHead>
            <TableHead>Failed</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {result.runs.map((run) => (
            <TableRow key={`${run.target_date ?? 'unknown'}:${run.status}`}>
              <TableCell>{run.target_date ?? '—'}</TableCell>
              <TableCell>{run.status}</TableCell>
              <TableCell>{run.processed ?? 0}</TableCell>
              <TableCell>{run.created ?? 0}</TableCell>
              <TableCell>{run.skipped ?? 0}</TableCell>
              <TableCell>{run.failed ?? 0}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
