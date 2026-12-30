import { useState } from 'react';
import { Shield } from 'lucide-react';
import { type MemoryRecord, memoryTypeLabel } from '@/types/memory';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Input } from '@/components/library/shadcn/input';
import { WorkspaceDailyReview } from '@/components/memory-app/WorkspaceDailyReview';
import { Badge } from '@/components/library/shadcn/badge';
import { LearningSuggestions } from '@/components/memory-app/LearningSuggestions';
import { titleCase, formatDate } from '../memory/labels';

export function SummaryReviewPanel({
  memories,
  ownerId,
}: {
  memories: MemoryRecord[];
  ownerId?: string;
}) {
  const [summaryType, setSummaryType] = useState<'all' | 'daily_summary' | 'run_summary'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [conversationId, setConversationId] = useState('');
  const [executionId, setExecutionId] = useState('');
  const summaryMemories = memories
    .filter((memory) => {
      if (memory.memory_type !== 'daily_summary' && memory.memory_type !== 'run_summary') {
        return false;
      }
      if (summaryType !== 'all' && memory.memory_type !== summaryType) {
        return false;
      }
      const sourceConversationId = memory.source_conversation_id || memory.conversation_id || '';
      if (conversationId.trim() && !sourceConversationId.includes(conversationId.trim())) {
        return false;
      }
      if (executionId.trim() && !(memory.source_execution_id || '').includes(executionId.trim())) {
        return false;
      }
      const summaryDate = memory.summary_date || memory.created_at || memory.updated_at || '';
      if (dateFrom && summaryDate < dateFrom) {
        return false;
      }
      if (dateTo && summaryDate > dateTo) {
        return false;
      }
      return true;
    })
    .sort(
      (left, right) =>
        new Date(right.updated_at ?? 0).getTime() - new Date(left.updated_at ?? 0).getTime()
    );
  const dailySummaries = summaryMemories.filter((memory) => memory.memory_type === 'daily_summary');
  const runSummaries = summaryMemories.filter((memory) => memory.memory_type === 'run_summary');

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Shield className="h-5 w-5" />
          Recent summaries
        </CardTitle>
        <CardDescription>
          Review daily and run summaries separately from manual memories and compact packs.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <FormFieldGroup columns={2} className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <FormField label="Type" htmlFor="summary-review-type">
            <NativeSelect
              id="summary-review-type"
              value={summaryType}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              onChange={(event) =>
                setSummaryType(event.target.value as 'all' | 'daily_summary' | 'run_summary')
              }
            >
              <option value="all">All summaries</option>
              <option value="daily_summary">Daily summaries</option>
              <option value="run_summary">Run summaries</option>
            </NativeSelect>
          </FormField>
          <FormField label="Date from" htmlFor="summary-review-from">
            <Input
              id="summary-review-from"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </FormField>
          <FormField label="Date to" htmlFor="summary-review-to">
            <Input
              id="summary-review-to"
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </FormField>
          <FormField label="Conversation" htmlFor="summary-review-conversation">
            <Input
              id="summary-review-conversation"
              value={conversationId}
              onChange={(event) => setConversationId(event.target.value)}
              placeholder="conversation id"
            />
          </FormField>
          <FormField label="Execution" htmlFor="summary-review-execution">
            <Input
              id="summary-review-execution"
              value={executionId}
              onChange={(event) => setExecutionId(event.target.value)}
              placeholder="execution id"
            />
          </FormField>
        </FormFieldGroup>

        {ownerId && <WorkspaceDailyReview ownerId={ownerId} />}
        {summaryMemories.length === 0 ? (
          <div className="rounded-md border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600">
            No summaries match the current filters.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <SummaryList title="Daily summaries" memories={dailySummaries} ownerId={ownerId} />
            <SummaryList title="Run summaries" memories={runSummaries} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SummaryList({
  title,
  memories,
  ownerId,
}: {
  title: string;
  memories: MemoryRecord[];
  ownerId?: string;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <Badge variant="secondary">{memories.length}</Badge>
      </div>
      {memories.length === 0 ? (
        <div className="rounded-md border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600">
          No records.
        </div>
      ) : (
        <div className="space-y-3">
          {memories.slice(0, 12).map((memory) => (
            <div key={memory.id} className="rounded-md border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                {memory.memory_type ? (
                  <Badge variant="outline">{memoryTypeLabel(memory.memory_type)}</Badge>
                ) : null}
                {memory.status ? (
                  <Badge variant={memory.status === 'active' ? 'successful' : 'secondary'}>
                    {titleCase(memory.status)}
                  </Badge>
                ) : null}
                <Badge variant="secondary">{formatDate(memory.summary_date)}</Badge>
                {memory.sensitive ? <Badge variant="destructive">Sensitive</Badge> : null}
              </div>
              <p className="mt-3 font-medium text-slate-900">{memory.summary || memory.id}</p>
              <p className="mt-1 line-clamp-6 whitespace-pre-wrap text-sm text-slate-600">
                {memory.content}
              </p>
              <div className="mt-3 grid gap-2 text-xs text-slate-500 md:grid-cols-2">
                <div>
                  Source conversation:{' '}
                  {memory.source_conversation_id || memory.conversation_id || '—'}
                </div>
                <div>Source execution: {memory.source_execution_id || '—'}</div>
              </div>
              {ownerId &&
              memory.created_by_user_id === ownerId &&
              memory.metadata?.learning_review ? (
                <LearningSuggestions memoryId={memory.id} />
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
