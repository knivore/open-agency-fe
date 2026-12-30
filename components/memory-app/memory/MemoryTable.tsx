import { useRouter } from 'next/navigation';
import { ExternalLink, Eye, MoreHorizontal } from 'lucide-react';
import Link from 'next/link';
import { type MemoryRecord, memoryTypeLabel } from '@/types/memory';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { Button } from '@/components/library/shadcn/button';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/library/shadcn/table';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import { Badge } from '@/components/library/shadcn/badge';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
} from '@/components/library/shadcn/dropdown-menu';
import { memoryMode, scopeLabel, titleCase, formatDateTime } from './labels';

export function MemoryTable({
  memories,
  onOpenMemory,
  selectedMemoryIds,
  onSelectionChange,
  onArchiveSelected,
  isArchiving,
}: {
  memories: MemoryRecord[];
  onOpenMemory: (memoryId: string) => void;
  selectedMemoryIds: Set<string>;
  onSelectionChange: (memoryIds: Set<string>) => void;
  onArchiveSelected: () => void;
  isArchiving: boolean;
}) {
  const router = useRouter();
  const openSourceConversation = (id: string) => {
    window.localStorage.setItem('agency.active_conversation_id', id);
    router.push('/assistant');
  };
  const visibleMemoryIds = memories.map((memory) => memory.id);
  const allVisibleSelected =
    visibleMemoryIds.length > 0 && visibleMemoryIds.every((id) => selectedMemoryIds.has(id));
  const someVisibleSelected = visibleMemoryIds.some((id) => selectedMemoryIds.has(id));

  const toggleVisible = (checked: boolean) => {
    const next = new Set(selectedMemoryIds);
    visibleMemoryIds.forEach((id) => (checked ? next.add(id) : next.delete(id)));
    onSelectionChange(next);
  };

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-lg">Durable memories</CardTitle>
          <CardDescription>
            {memories.length} records shown. Select records to apply a safe bulk action.
          </CardDescription>
        </div>
        {selectedMemoryIds.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--agency-shell-border) bg-(--agency-active-bg) px-3 py-2">
            <span className="text-sm font-medium">{selectedMemoryIds.size} selected</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onSelectionChange(new Set())}
            >
              Clear
            </Button>
            <ConfirmActionDialog
              trigger={
                <Button type="button" variant="outline" size="sm">
                  Archive selected
                </Button>
              }
              title={`Archive ${selectedMemoryIds.size} memories?`}
              description="Archived memories remain available for review and can be restored individually. Records that fail to update will stay selected."
              confirmLabel="Archive memories"
              pendingLabel="Archiving…"
              pending={isArchiving}
              onConfirm={onArchiveSelected}
            />
          </div>
        ) : null}
      </CardHeader>
      <CardContent>
        <Table className="table-fixed sm:table-auto">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Select all visible memories"
                  checked={
                    allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false
                  }
                  onCheckedChange={(checked) => toggleVisible(checked === true)}
                />
              </TableHead>
              <TableHead className="w-1/2 min-w-40">Summary</TableHead>
              <TableHead className="hidden md:table-cell">Type</TableHead>
              <TableHead className="hidden md:table-cell">Scope</TableHead>
              <TableHead className="hidden 2xl:table-cell">Source</TableHead>
              <TableHead className="hidden 2xl:table-cell">Mode</TableHead>
              <TableHead className="hidden sm:table-cell">Status</TableHead>
              <TableHead className="hidden text-right 2xl:table-cell">Importance</TableHead>
              <TableHead className="hidden 2xl:table-cell">Sensitive</TableHead>
              <TableHead className="hidden lg:table-cell">Embedding</TableHead>
              <TableHead className="hidden xl:table-cell">Updated</TableHead>
              <TableHead className="sticky right-0 w-16 bg-card text-right sm:w-auto">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {memories.map((memory) => {
              const mode = memoryMode(memory);
              const sourceConversationId = memory.source_conversation_id || memory.conversation_id;
              return (
                <TableRow
                  key={memory.id}
                  data-state={selectedMemoryIds.has(memory.id) ? 'selected' : undefined}
                >
                  <TableCell>
                    <Checkbox
                      aria-label={`Select ${memory.summary || memory.id}`}
                      checked={selectedMemoryIds.has(memory.id)}
                      onCheckedChange={(checked) => {
                        const next = new Set(selectedMemoryIds);
                        checked === true ? next.add(memory.id) : next.delete(memory.id);
                        onSelectionChange(next);
                      }}
                    />
                  </TableCell>
                  <TableCell className="min-w-0">
                    <button
                      type="button"
                      className="block w-full min-w-0 max-w-sm text-left"
                      onClick={() => onOpenMemory(memory.id)}
                    >
                      <span className="line-clamp-2 break-words font-medium text-foreground">
                        {memory.summary || memory.content || memory.id}
                      </span>
                      <span className="mt-1 block truncate text-xs text-neutral-500">
                        {scopeLabel(memory.scope)} · {memory.source || 'manual'}
                        {memory.sensitive ? ' · Sensitive' : ''}
                      </span>
                      <span
                        className="mt-1 block max-w-40 truncate font-mono text-[10px] text-muted-foreground"
                        title={memory.id}
                      >
                        {memory.id}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {memory.memory_type ? (
                      <Badge variant="outline">{memoryTypeLabel(memory.memory_type)}</Badge>
                    ) : (
                      <span className="text-neutral-500">—</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Badge variant="secondary">{scopeLabel(memory.scope)}</Badge>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap 2xl:table-cell">
                    {memory.source || 'manual'}
                  </TableCell>
                  <TableCell className="hidden 2xl:table-cell">
                    {mode ? titleCase(mode) : '—'}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {memory.status ? (
                      <Badge variant={memory.status === 'active' ? 'successful' : 'secondary'}>
                        {titleCase(memory.status)}
                      </Badge>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className="hidden text-right 2xl:table-cell">
                    {memory.importance ?? '—'}
                  </TableCell>
                  <TableCell className="hidden 2xl:table-cell">
                    {memory.sensitive ? (
                      <Badge variant="destructive">Yes</Badge>
                    ) : (
                      <Badge variant="outline">No</Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <Badge variant={memory.embedding_model_profile_id ? 'successful' : 'outline'}>
                      {memory.embedding_model_profile_id ? 'Embedded' : 'Missing'}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground xl:table-cell">
                    {formatDateTime(memory.updated_at)}
                  </TableCell>
                  <TableCell className="sticky right-0 bg-card text-right">
                    <div className="hidden justify-end gap-1 sm:flex">
                      {sourceConversationId ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={`Open chat for ${memory.summary || memory.id}`}
                          title="Open source conversation"
                          onClick={() => openSourceConversation(sourceConversationId)}
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                      ) : null}
                      {memory.workflow_id ? (
                        <Button type="button" variant="outline" size="icon" asChild>
                          <Link
                            href={`/workflows/${memory.workflow_id}`}
                            aria-label={`Open workflow for ${memory.summary || memory.id}`}
                            title="Open workflow"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={`Open ${memory.summary || memory.id}`}
                        title="Open memory details"
                        onClick={() => onOpenMemory(memory.id)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="sm:hidden">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label={`Actions for ${memory.summary || memory.id}`}
                          >
                            <MoreHorizontal data-icon="inline-start" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuGroup>
                            <DropdownMenuItem onSelect={() => onOpenMemory(memory.id)}>
                              Inspect memory
                            </DropdownMenuItem>
                            {sourceConversationId ? (
                              <DropdownMenuItem
                                onSelect={() => openSourceConversation(sourceConversationId)}
                              >
                                Open source conversation
                              </DropdownMenuItem>
                            ) : null}
                            {memory.workflow_id ? (
                              <DropdownMenuItem asChild>
                                <Link href={`/workflows/${memory.workflow_id}`}>Open workflow</Link>
                              </DropdownMenuItem>
                            ) : null}
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
