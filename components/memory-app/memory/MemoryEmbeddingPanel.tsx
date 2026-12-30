import { useState } from 'react';
import { DatabaseZap } from 'lucide-react';
import type { MemoryRecord } from '@/types/memory';
import { memoriesApi } from '@/lib/api/backend/memory';
import { appFeedback } from '@/lib/appFeedback';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { Button } from '@/components/library/shadcn/button';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import { memoryDocumentId } from './labels';
import { MaintenanceReviewCard } from './MaintenanceReviewCard';

export function MemoryEmbeddingPanel({
  memories,
  onBackfilled,
  onOpenMemory,
}: {
  memories: MemoryRecord[];
  onBackfilled: () => Promise<void> | void;
  onOpenMemory: (memoryId: string) => void;
}) {
  // Keep forms locked through both the request and its refresh.
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const embeddedCount = memories.filter((memory) =>
    Boolean(memory.embedding_model_profile_id)
  ).length;
  const pendingCount = Math.max(memories.length - embeddedCount, 0);
  const modelDistribution = Array.from(
    memories.reduce((counts, memory) => {
      const model = memory.embedding_model || 'Unembedded';
      counts.set(model, (counts.get(model) ?? 0) + 1);
      return counts;
    }, new Map<string, number>())
  ).sort(([left], [right]) => left.localeCompare(right));
  const sensitiveMemories = memories
    .filter((memory) => memory.sensitive)
    .sort(
      (left, right) =>
        new Date(right.updated_at ?? 0).getTime() - new Date(left.updated_at ?? 0).getTime()
    )
    .slice(0, 8);
  const supersededCompactPacks = memories
    .filter(
      (memory) =>
        memory.status === 'superseded' &&
        (memory.memory_type === 'context_pack' || memory.source === 'compact_tool')
    )
    .sort(
      (left, right) =>
        new Date(right.updated_at ?? 0).getTime() - new Date(left.updated_at ?? 0).getTime()
    )
    .slice(0, 8);
  const orphanedDocumentChunks = memories
    .filter((memory) => memory.source === 'document_upload' && !memoryDocumentId(memory))
    .sort(
      (left, right) =>
        new Date(right.updated_at ?? 0).getTime() - new Date(left.updated_at ?? 0).getTime()
    )
    .slice(0, 8);

  const runBackfill = async (force: boolean) => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      const result = await memoriesApi.backfillEmbeddings({ limit: 250, force });
      await onBackfilled();
      appFeedback.success(
        `Embedding backfill updated ${result.updated}, skipped ${result.skipped}, failed ${result.failed}.`
      );
    } catch (backfillError) {
      setError(
        backfillError instanceof Error ? backfillError.message : 'Failed to backfill embeddings.'
      );
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card className="border-slate-200 bg-slate-50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <DatabaseZap className="h-5 w-5" />
            Vector retrieval
          </CardTitle>
          <CardDescription>
            Uses the backend embedding model profile when `MEMORY_EMBEDDING_MODEL_PROFILE_ID` is
            configured.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
                Vectorized
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{embeddedCount}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
                Missing vector
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{pendingCount}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
                Embedding distribution
              </p>
              <p className="mt-1 text-sm text-slate-800">
                {modelDistribution.length
                  ? modelDistribution.map(([model, count]) => `${model}: ${count}`).join(', ')
                  : 'None stored yet'}
              </p>
            </div>
          </div>
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Rebuild all vectors can be slow and replaces existing embedding rows for the loaded
            slice. Prefer backfilling missing vectors for routine maintenance.
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => runBackfill(false)}
            >
              {isPending ? 'Backfilling...' : 'Backfill missing vectors'}
            </Button>
            <ConfirmActionDialog
              trigger={
                <Button type="button" variant="outline" disabled={isPending}>
                  Rebuild all vectors
                </Button>
              }
              title="Rebuild every loaded vector?"
              description="This can be slow and replaces existing embeddings for the loaded memory slice. Use backfill missing vectors for routine maintenance."
              confirmLabel="Rebuild vectors"
              pendingLabel="Rebuilding…"
              pending={isPending}
              onConfirm={() => runBackfill(true)}
            />
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <MaintenanceReviewCard
          title="Sensitive memories"
          description="Records flagged sensitive in the current result set."
          memories={sensitiveMemories}
          emptyLabel="No sensitive memories loaded."
          onOpenMemory={onOpenMemory}
        />
        <MaintenanceReviewCard
          title="Superseded compact packs"
          description="Old context packs that have been replaced by newer packs."
          memories={supersededCompactPacks}
          emptyLabel="No superseded compact packs loaded."
          onOpenMemory={onOpenMemory}
        />
        <MaintenanceReviewCard
          title="Orphaned document chunks"
          description="Document upload chunks missing a document id in metadata."
          memories={orphanedDocumentChunks}
          emptyLabel="No orphaned document chunks loaded."
          onOpenMemory={onOpenMemory}
        />
      </div>
    </div>
  );
}
