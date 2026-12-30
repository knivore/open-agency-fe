import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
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
import type { CompactConversations } from './useCompactConversations';
import { titleCase } from '../memory/labels';

export function CompactBackfill({ model }: { model: CompactConversations }) {
  const { backfillMutation, backfillResult } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Admin compact backfill</CardTitle>
        <CardDescription>
          Batch-create or dry-run compact packs across matching conversations.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <FormField label="User filter" htmlFor="compact-backfill-user">
            <Input
              id="compact-backfill-user"
              value={model.backfillUserId}
              onChange={(event) => model.setBackfillUserId(event.target.value)}
              placeholder="user id"
            />
          </FormField>
          <FormField label="Workspace filter" htmlFor="compact-backfill-workspace">
            <Input
              id="compact-backfill-workspace"
              value={model.backfillWorkspaceId}
              onChange={(event) => model.setBackfillWorkspaceId(event.target.value)}
              placeholder="workspace id"
            />
          </FormField>
          <FormField label="Workflow filter" htmlFor="compact-backfill-workflow">
            <Input
              id="compact-backfill-workflow"
              value={model.backfillWorkflowId}
              onChange={(event) => model.setBackfillWorkflowId(event.target.value)}
              placeholder="workflow id"
            />
          </FormField>
          <FormField label="Limit" htmlFor="compact-backfill-limit">
            <Input
              id="compact-backfill-limit"
              type="number"
              min={1}
              value={model.backfillLimit}
              onChange={(event) => model.setBackfillLimit(event.target.value)}
            />
          </FormField>
        </FormFieldGroup>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <Input
              type="checkbox"
              checked={model.backfillDryRun}
              onChange={(event) => model.setBackfillDryRun(event.target.checked)}
            />
            Dry run
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <Input
              type="checkbox"
              checked={model.backfillSkipExisting}
              onChange={(event) => model.setBackfillSkipExisting(event.target.checked)}
            />
            Skip existing packs
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={backfillMutation.isPending}
            onClick={() => backfillMutation.mutate()}
          >
            {backfillMutation.isPending ? 'Running...' : 'Run backfill'}
          </Button>
        </div>

        {backfillResult ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">{backfillResult.status}</Badge>
              <Badge variant="secondary">{backfillResult.processed} processed</Badge>
              <Badge variant="successful">{backfillResult.created} created</Badge>
              <Badge variant="outline">{backfillResult.skipped} skipped</Badge>
              {backfillResult.failed ? (
                <Badge variant="destructive">{backfillResult.failed} failed</Badge>
              ) : null}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Conversation</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Compact</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {backfillResult.results.map((item) => (
                  <TableRow key={`${item.conversation_id}:${item.memory_id ?? item.status}`}>
                    <TableCell className="font-mono text-xs">{item.conversation_id}</TableCell>
                    <TableCell>{item.status}</TableCell>
                    <TableCell>{item.mode ? titleCase(item.mode) : '—'}</TableCell>
                    <TableCell>{item.estimated_source_tokens ?? '—'}</TableCell>
                    <TableCell>{item.estimated_compact_tokens ?? '—'}</TableCell>
                    <TableCell>{item.reason ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {backfillResult.progress.events.length > 0 ? (
              <div className="max-h-56 overflow-auto rounded-md border border-neutral-200 bg-neutral-50 p-3">
                {backfillResult.progress.events.map((event, index) => (
                  <p key={`${event.step}:${index}`} className="text-xs text-neutral-700">
                    {event.status} · {event.step}: {event.message}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
