import { useState } from 'react';
import { BrainCircuit, Save, Copy, ExternalLink, Trash2, Ban } from 'lucide-react';
import Link from 'next/link';
import {
  type MemoryRecord,
  type MemoryStatus,
  type MemoryExclusionTargetType,
  memoryTypeLabel,
} from '@/types/memory';
import { memoriesApi } from '@/lib/api/backend/memory';
import { appFeedback } from '@/lib/appFeedback';
import { AppDrawer } from '@/components/app-shell/AppOverlay';
import { Button } from '@/components/library/shadcn/button';
import { SheetClose } from '@/components/library/shadcn/sheet';
import { Badge } from '@/components/library/shadcn/badge';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { Input } from '@/components/library/shadcn/input';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Textarea } from '@/components/library/shadcn/textarea';
import {
  memoryMode,
  memoryDocumentId,
  memoryDocumentFilename,
  memoryExclusions,
  scopeLabel,
  titleCase,
  embeddingLabel,
  formatDateTime,
  formatDate,
  memoryStatuses,
  exclusionTargetTypes,
  metadataPreview,
} from './labels';

export function MemoryDetailSheet({
  memory,
  memories,
  open,
  onOpenChange,
  onChanged,
}: {
  memory: MemoryRecord | null;
  memories: MemoryRecord[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => Promise<void> | void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [content, setContent] = useState(memory?.content ?? '');
  const [summary, setSummary] = useState(memory?.summary ?? '');
  const [status, setStatus] = useState<MemoryStatus>(memory?.status ?? 'active');
  const [importance, setImportance] = useState(memory?.importance?.toString() ?? '');
  const [confirmed, setConfirmed] = useState(false);
  const [exclusionTargetType, setExclusionTargetType] =
    useState<MemoryExclusionTargetType>('global');
  const [exclusionTargetId, setExclusionTargetId] = useState('');
  const [exclusionReason, setExclusionReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  if (!memory) {
    return null;
  }

  const mode = memoryMode(memory);
  const documentId = memoryDocumentId(memory);
  const documentFilename = memoryDocumentFilename(memory);
  const exclusions = memoryExclusions(memory);
  const sourceConversationId = memory.source_conversation_id || memory.conversation_id;
  const supersededBy = memories.find((candidate) => candidate.supersedes_memory_id === memory.id);
  const editIsDirty =
    isEditing &&
    (content !== memory.content ||
      summary !== (memory.summary ?? '') ||
      status !== (memory.status ?? 'active') ||
      importance !== (memory.importance?.toString() ?? '') ||
      confirmed);
  const exclusionDraftIsDirty =
    exclusionTargetType !== 'global' ||
    Boolean(exclusionTargetId.trim()) ||
    Boolean(exclusionReason.trim());

  const resetDrafts = () => {
    setContent(memory.content);
    setSummary(memory.summary ?? '');
    setStatus(memory.status ?? 'active');
    setImportance(memory.importance?.toString() ?? '');
    setConfirmed(false);
    setIsEditing(false);
    setExclusionTargetType('global');
    setExclusionTargetId('');
    setExclusionReason('');
    setError(null);
  };

  const handleUpdate = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.updateMemory(memory.id, {
        confirmed,
        patch: {
          content: content.trim(),
          summary: summary.trim() || null,
          status,
          importance: importance.trim() ? Number(importance) : null,
        },
      });
      await onChanged();
      setIsEditing(false);
      appFeedback.success('Memory updated.');
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Failed to update memory.');
    } finally {
      setIsPending(false);
    }
  };

  const handleDelete = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.deleteMemory(memory.id);
      await onChanged();
      onOpenChange(false);
      appFeedback.success('Memory deleted.');
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Failed to delete memory.');
    } finally {
      setIsPending(false);
    }
  };

  const handleCopy = () => {
    void navigator.clipboard.writeText(memory.content);
    appFeedback.success('Memory content copied.');
  };

  const handleAddExclusion = async () => {
    if (isPending) return;
    const targetId = exclusionTargetId.trim();
    if (exclusionTargetType !== 'global' && !targetId) {
      setError('Target ID is required for non-global exclusions.');
      return;
    }
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.addMemoryExclusion(memory.id, {
        targetType: exclusionTargetType,
        targetId: exclusionTargetType === 'global' ? null : targetId,
        reason: exclusionReason.trim() || null,
      });
      await onChanged();
      setExclusionTargetType('global');
      setExclusionTargetId('');
      setExclusionReason('');
      appFeedback.success('Memory exclusion saved.');
    } catch (excludeError) {
      setError(excludeError instanceof Error ? excludeError.message : 'Failed to exclude memory.');
    } finally {
      setIsPending(false);
    }
  };

  const handleRemoveExclusion = async (exclusionId: string) => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.deleteMemoryExclusion(memory.id, exclusionId);
      await onChanged();
      appFeedback.success('Memory exclusion removed.');
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Failed to remove exclusion.');
    } finally {
      setIsPending(false);
    }
  };

  return (
    <AppDrawer
      open={open}
      onOpenChange={onOpenChange}
      dirty={editIsDirty || exclusionDraftIsDirty}
      busy={isPending}
      onDiscard={resetDrafts}
      width="md"
      icon={<BrainCircuit className="size-4" aria-hidden="true" />}
      title={memory.summary || memory.content.slice(0, 80) || memory.id}
      description={memory.id}
      bodyClassName="flex flex-col gap-5"
      footer={
        isEditing ? (
          <>
            <Button type="button" variant="outline" disabled={isPending} onClick={resetDrafts}>
              Cancel edits
            </Button>
            <Button type="button" disabled={isPending || !content.trim()} onClick={handleUpdate}>
              <Save data-icon="inline-start" />
              {isPending ? 'Saving...' : 'Save changes'}
            </Button>
          </>
        ) : (
          <>
            <SheetClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Close
              </Button>
            </SheetClose>
            <Button type="button" disabled={isPending} onClick={() => setIsEditing(true)}>
              Edit memory
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{scopeLabel(memory.scope)}</Badge>
          {memory.memory_type ? (
            <Badge variant="outline">{memoryTypeLabel(memory.memory_type)}</Badge>
          ) : null}
          {mode ? <Badge variant="outline">{titleCase(mode)}</Badge> : null}
          {memory.status ? (
            <Badge variant={memory.status === 'active' ? 'successful' : 'secondary'}>
              {titleCase(memory.status)}
            </Badge>
          ) : null}
          {memory.sensitive ? <Badge variant="destructive">Sensitive</Badge> : null}
          <Badge variant={memory.embedding_model_profile_id ? 'successful' : 'outline'}>
            {embeddingLabel(memory)}
          </Badge>
        </div>

        <div className="grid gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-3 text-sm md:grid-cols-2">
          <DetailField label="Source" value={memory.source || 'manual'} />
          <DetailField label="Importance" value={memory.importance ?? '—'} />
          <DetailField label="Updated" value={formatDateTime(memory.updated_at)} />
          <DetailField label="Summary date" value={formatDate(memory.summary_date)} />
          <DetailField label="Conversation" value={sourceConversationId || '—'} />
          <DetailField label="Execution" value={memory.source_execution_id || '—'} />
          <DetailField label="Document" value={documentFilename || documentId || '—'} />
          <DetailField label="Agent" value={memory.agent_id || '—'} />
          <DetailField label="Workflow" value={memory.workflow_id || '—'} />
          <DetailField label="Workspace" value={memory.workspace_id || '—'} />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={handleCopy}>
            <Copy className="mr-2 h-4 w-4" />
            Copy content
          </Button>
          {memory.workflow_id ? (
            <Button type="button" variant="outline" asChild>
              <Link href={`/workflows/${memory.workflow_id}`}>
                <ExternalLink className="mr-2 h-4 w-4" />
                Workflow
              </Link>
            </Button>
          ) : null}
          <ConfirmActionDialog
            trigger={
              <Button type="button" variant="destructive" disabled={isPending}>
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </Button>
            }
            title="Delete this memory?"
            description={`This permanently removes ${memory.summary || memory.id}. This action cannot be undone.`}
            confirmLabel="Delete memory"
            pendingLabel="Deleting…"
            pending={isPending}
            destructive
            onConfirm={handleDelete}
          />
        </div>

        {isEditing ? (
          <Card className="border-primary-100">
            <CardHeader>
              <CardTitle className="text-base">Edit memory</CardTitle>
              <CardDescription>Updates use the existing durable-memory API.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <FormFieldGroup columns={3} className="grid gap-3 md:grid-cols-3">
                <FormField label="Summary" htmlFor="memory-edit-summary" className="md:col-span-2">
                  <Input
                    id="memory-edit-summary"
                    value={summary}
                    onChange={(event) => setSummary(event.target.value)}
                    disabled={isPending}
                  />
                </FormField>
                <FormField label="Status" htmlFor="memory-edit-status">
                  <NativeSelect
                    id="memory-edit-status"
                    value={status}
                    onChange={(event) => setStatus(event.target.value as MemoryStatus)}
                    disabled={isPending}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    {memoryStatuses.map((item) => (
                      <option key={item} value={item}>
                        {titleCase(item)}
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
              </FormFieldGroup>
              <FormField label="Content" htmlFor="memory-edit-content">
                <Textarea
                  id="memory-edit-content"
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  disabled={isPending}
                  className="min-h-40"
                />
              </FormField>
              <div className="grid gap-3 md:grid-cols-2">
                <FormField label="Importance" htmlFor="memory-edit-importance">
                  <Input
                    id="memory-edit-importance"
                    type="number"
                    min={0}
                    max={100}
                    value={importance}
                    onChange={(event) => setImportance(event.target.value)}
                    disabled={isPending}
                  />
                </FormField>
                <label className="flex items-center gap-2 pt-7 text-xs text-neutral-700">
                  <Input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                    disabled={isPending}
                  />
                  Confirm sensitive update
                </label>
              </div>
            </CardContent>
          </Card>
        ) : null}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Content</h3>
          <div className="rounded-md border border-neutral-200 bg-white p-3 text-sm text-neutral-700">
            <p className="whitespace-pre-wrap">{memory.content}</p>
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Tags</h3>
          {memory.tags.length ? (
            <div className="flex flex-wrap gap-1">
              {memory.tags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-500">No tags.</p>
          )}
        </section>

        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Exclusions</h3>
            <p className="text-xs text-neutral-500">
              Excluded memories stay stored, but catalog linkers skip them for matching targets.
            </p>
          </div>
          {exclusions.length ? (
            <div className="space-y-2">
              {exclusions.map((exclusion) => (
                <div
                  key={exclusion.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-3 text-sm"
                >
                  <div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline">{titleCase(exclusion.targetType)}</Badge>
                      {exclusion.targetId ? (
                        <Badge variant="secondary">{exclusion.targetId}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-2 text-neutral-600">
                      {exclusion.reason || 'No reason provided.'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => handleRemoveExclusion(exclusion.id)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-500">No exclusions configured.</p>
          )}
          <div className="rounded-md border border-dashed border-neutral-300 p-3">
            <FormFieldGroup columns={3} className="grid gap-3 md:grid-cols-3">
              <FormField label="Target type" htmlFor="memory-exclusion-target-type">
                <NativeSelect
                  id="memory-exclusion-target-type"
                  value={exclusionTargetType}
                  onChange={(event) =>
                    setExclusionTargetType(event.target.value as MemoryExclusionTargetType)
                  }
                  disabled={isPending}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {exclusionTargetTypes.map((item) => (
                    <option key={item} value={item}>
                      {titleCase(item)}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <FormField
                label="Target ID"
                htmlFor="memory-exclusion-target-id"
                className="md:col-span-2"
              >
                <Input
                  id="memory-exclusion-target-id"
                  value={exclusionTargetId}
                  onChange={(event) => setExclusionTargetId(event.target.value)}
                  disabled={isPending || exclusionTargetType === 'global'}
                  placeholder="workflow, agent, task, conversation, or run id"
                />
              </FormField>
            </FormFieldGroup>
            <FormField label="Reason" htmlFor="memory-exclusion-reason" className="mt-3 ">
              <Input
                id="memory-exclusion-reason"
                value={exclusionReason}
                onChange={(event) => setExclusionReason(event.target.value)}
                disabled={isPending}
                placeholder="Outdated, irrelevant, or unsafe for this target"
              />
            </FormField>
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              disabled={
                isPending || (exclusionTargetType !== 'global' && !exclusionTargetId.trim())
              }
              onClick={handleAddExclusion}
            >
              <Ban className="mr-2 h-4 w-4" />
              Add exclusion
            </Button>
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Source and lineage</h3>
          <div className="grid gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-3 text-sm md:grid-cols-2">
            <DetailField label="Supersedes" value={memory.supersedes_memory_id || '—'} />
            <DetailField label="Superseded by" value={supersededBy?.id || '—'} />
            <DetailField
              label="Archived start"
              value={formatDateTime(memory.archived_window_start)}
            />
            <DetailField label="Archived end" value={formatDateTime(memory.archived_window_end)} />
            <DetailField label="Created by" value={memory.created_by_user_id || '—'} />
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Embedding details</h3>
          <div className="grid gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-3 text-sm md:grid-cols-2">
            <DetailField label="Model profile" value={memory.embedding_model_profile_id || '—'} />
            <DetailField label="Model" value={memory.embedding_model || '—'} />
            <DetailField label="Dimensions" value={memory.embedding_dimensions ?? '—'} />
            <DetailField label="Embedded at" value={formatDateTime(memory.embedded_at)} />
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Metadata</h3>
          <pre className="max-h-72 overflow-auto rounded-md border border-neutral-200 bg-neutral-950 p-3 text-xs text-neutral-100">
            {metadataPreview(memory)}
          </pre>
        </section>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </div>
    </AppDrawer>
  );
}

export function DetailField({ label, value }: { label: string; value: string | number | null }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.14em] text-neutral-500">{label}</p>
      <p className="mt-1 break-all text-neutral-900">{value ?? '—'}</p>
    </div>
  );
}
