import { useQueryClient, useQuery, useMutation } from '@tanstack/react-query';
import { Eye, Trash2 } from 'lucide-react';
import type { WorkflowDefinition } from '@/types/workflows';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { memoriesApi } from '@/lib/api/backend/memory';
import { useWorkflowMemoryLinks } from './useWorkflowMemoryLinks';
import type { MemoryCatalogItem } from '@/types/memory';
import { documentsApi } from '@/lib/api/backend/documents';
import { isApiError } from '@/lib/api/errors';
import { appFeedback } from '@/lib/appFeedback';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { Button } from '@/components/library/shadcn/button';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/library/shadcn/table';
import { Badge } from '@/components/library/shadcn/badge';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import { WorkflowLinkFields } from './WorkflowLinkFields';
import { scopeLabel, formatDateTime } from '../memory/labels';

export function DocumentCatalogPanel({
  onOpenMemory,
  workflows,
}: {
  onOpenMemory: (memoryId: string) => void;
  workflows: WorkflowDefinition[];
}) {
  const queryClient = useQueryClient();
  const {
    link,
    linkMutation,
    linkedIds: linkedDocumentKeys,
  } = useWorkflowMemoryLinks<MemoryCatalogItem>(workflows, {
    refType: 'memory_collection',
    reference: (item) => ({ refType: item.refType, refId: item.documentId || item.id }),
    successMessage: 'Document memory group linked.',
    errorMessage: 'Failed to link document memory group.',
  });
  const catalogQuery = useQuery({
    queryKey: [...queryKeys.backendMemoryCatalog(), 'documents'],
    queryFn: () => memoriesApi.listMemoryCatalog({ limit_per_group: 100 }),
  });
  const deleteMutation = useMutation({
    mutationFn: async (item: MemoryCatalogItem) => {
      const documentId = item.documentId || item.id;
      try {
        return await documentsApi.deleteDocument(documentId);
      } catch (error) {
        if (!isApiError(error) || error.status !== 404) {
          throw error;
        }
      }
      return memoriesApi.deleteDocumentMemories(documentId, {
        scope: item.scope,
        workflow_id: item.workflowId || undefined,
        conversation_id: item.conversationId || undefined,
        agent_id: item.agentId || undefined,
      });
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.backendMemories() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backendMemoryCatalog() }),
      ]);
      const removedChunks =
        'deleted_memory_count' in result && typeof result.deleted_memory_count === 'number'
          ? result.deleted_memory_count
          : 'deleted_count' in result && typeof result.deleted_count === 'number'
            ? result.deleted_count
            : 0;
      appFeedback.success(
        removedChunks > 0
          ? `Removed document and ${removedChunks} memory chunk${removedChunks === 1 ? '' : 's'}.`
          : 'Removed uploaded document.'
      );
    },
    onError: (error) => {
      appFeedback.error(
        error instanceof Error ? error.message : 'Failed to remove document memories.'
      );
    },
  });
  const documents =
    catalogQuery.data?.groups.find((group) => group.key === 'documents')?.items ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Uploaded document groups</CardTitle>
        <CardDescription>
          Existing file-ingestion memories grouped by document, with chunk counts and context.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <WorkflowLinkFields link={link} />
        {catalogQuery.isLoading ? (
          <p className="text-sm text-neutral-500">Loading uploaded documents...</p>
        ) : catalogQuery.isError ? (
          <div className="space-y-3">
            <p className="text-sm text-red-600">Failed to load uploaded document groups.</p>
            <Button type="button" variant="outline" onClick={() => void catalogQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : documents.length === 0 ? (
          <p className="text-sm text-neutral-500">No uploaded document memories yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-65">Document</TableHead>
                <TableHead>Scope</TableHead>
                <TableHead>Tags</TableHead>
                <TableHead>Chunks</TableHead>
                <TableHead>Embedding</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.map((item) => (
                <TableRow key={`${item.scope}:${item.id}`}>
                  <TableCell>
                    <div className="max-w-md">
                      <p className="truncate font-medium text-neutral-900">
                        {item.documentFilename || item.label}
                      </p>
                      <p className="mt-1 truncate text-xs text-neutral-500">
                        {item.documentId || item.id}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{scopeLabel(item.scope)}</Badge>
                  </TableCell>
                  <TableCell>
                    {item.tags.length > 0 ? (
                      <div className="flex max-w-2xs flex-wrap gap-1">
                        {item.tags.slice(0, 4).map((tag) => (
                          <Badge key={tag} variant="outline">
                            {tag}
                          </Badge>
                        ))}
                        {item.tags.length > 4 ? (
                          <Badge variant="secondary">+{item.tags.length - 4}</Badge>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-sm text-neutral-500">—</span>
                    )}
                  </TableCell>
                  <TableCell>{item.chunkCount}</TableCell>
                  <TableCell>
                    <Badge variant={item.embedded ? 'successful' : 'outline'}>
                      {item.embedded ? 'Embedded' : 'Missing'}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-neutral-600">
                    {formatDateTime(item.updatedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={
                          !link.selectedWorkflow ||
                          item.refType !== 'memory_collection' ||
                          linkedDocumentKeys.has(item.documentId || item.id) ||
                          linkMutation.isPending
                        }
                        onClick={() => linkMutation.mutate(item)}
                      >
                        {linkedDocumentKeys.has(item.documentId || item.id) ? 'Linked' : 'Link'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={item.memoryIds.length === 0}
                        onClick={() => onOpenMemory(item.memoryIds[0])}
                      >
                        <Eye className="mr-2 h-4 w-4" />
                        Chunks
                      </Button>
                      <ConfirmActionDialog
                        trigger={
                          <Button
                            type="button"
                            variant="destructive"
                            disabled={deleteMutation.isPending}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Remove
                          </Button>
                        }
                        title={`Remove ${item.documentFilename || item.label}?`}
                        description={`This permanently deletes ${item.chunkCount} memory chunk${item.chunkCount === 1 ? '' : 's'} from this context.`}
                        confirmLabel="Remove document memory"
                        pendingLabel="Removing…"
                        pending={deleteMutation.isPending}
                        destructive
                        onConfirm={() => deleteMutation.mutate(item)}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
