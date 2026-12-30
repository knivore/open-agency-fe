import { Copy, ExternalLink, Save } from 'lucide-react';
import type { MemoryRecord } from '@/types/memory';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/library/shadcn/table';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import type { CompactConversations } from './useCompactConversations';
import { WorkflowLinkFields } from '../links/WorkflowLinkFields';
import { memoryMode, titleCase, formatDateTime } from '../memory/labels';

export function compactPackTitle(pack: MemoryRecord) {
  return pack.summary?.trim() || pack.content.slice(0, 80) || pack.id;
}

export function SavedCompactPacks({ model }: { model: CompactConversations }) {
  const {
    link,
    conversationId,
    compactPacksQuery,
    copyText,
    handlePackInNewChat,
    createWorkflowMutation,
    linkedPackIds,
    linkMutation,
  } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Saved compact packs</CardTitle>
        <CardDescription>
          Review saved packs for the selected conversation and link them to workflow graph contexts.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <WorkflowLinkFields link={link} />

        {!conversationId ? (
          <p className="text-sm text-neutral-500">Select a conversation to load compact packs.</p>
        ) : compactPacksQuery.isLoading ? (
          <p className="text-sm text-neutral-500">Loading compact packs...</p>
        ) : compactPacksQuery.data?.items.length === 0 ? (
          <p className="text-sm text-neutral-500">No compact packs saved for this conversation.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-65">Pack</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Sensitive</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(compactPacksQuery.data?.items ?? []).map((pack) => (
                <TableRow key={pack.id}>
                  <TableCell>
                    <div className="max-w-md">
                      <p className="truncate font-medium text-neutral-900">
                        {compactPackTitle(pack)}
                      </p>
                      <p className="mt-1 truncate text-xs text-neutral-500">{pack.id}</p>
                    </div>
                  </TableCell>
                  <TableCell>
                    {memoryMode(pack) ? titleCase(memoryMode(pack) ?? '') : '—'}
                  </TableCell>
                  <TableCell>
                    <Badge variant={pack.status === 'active' ? 'successful' : 'secondary'}>
                      {titleCase(pack.status ?? 'active')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {pack.sensitive ? (
                      <Badge variant="destructive">Yes</Badge>
                    ) : (
                      <Badge variant="outline">No</Badge>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-neutral-600">
                    {formatDateTime(pack.updated_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => copyText(pack.content)}
                      >
                        <Copy className="mr-2 h-4 w-4" />
                        Copy
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handlePackInNewChat(pack)}
                      >
                        <ExternalLink className="mr-2 h-4 w-4" />
                        Use in chat
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={createWorkflowMutation.isPending}
                        onClick={() => createWorkflowMutation.mutate(pack)}
                      >
                        <Save className="mr-2 h-4 w-4" />
                        Workflow
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={
                          !link.selectedWorkflow ||
                          linkedPackIds.has(pack.id) ||
                          linkMutation.isPending
                        }
                        onClick={() => linkMutation.mutate(pack)}
                      >
                        {linkedPackIds.has(pack.id) ? 'Linked' : 'Link'}
                      </Button>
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
