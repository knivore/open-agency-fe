'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/library/shadcn/badge';
import {
  ArrowLeft,
  Eye,
  Info,
  Save,
  Settings2,
  Workflow,
  Download,
  MoreHorizontal,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkflowAutoSaveStatus } from './editor/types';
import { Button } from '../library/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../library/shadcn/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../library/shadcn/tooltip';
import PageHeader from '@/components/app-shell/PageHeader';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import WorkflowDeleteAction from '@/components/workflow/WorkflowDeleteAction';
import { cn } from '@/lib/utils';

interface WorkflowDetailHeaderProps {
  protectedWorkflow?: boolean;
  workflowId: string;
  savedRevision?: number;
  savedVersion?: string;
  workflowName: string;
  workflowDescription?: string | null;
  isEditing: boolean;
  hasUnsavedChanges: boolean;
  isExecuting: boolean;
  onSave: () => void;
  autoSaveStatus?: WorkflowAutoSaveStatus;
  onOpenSettings?: () => void;
  onReturnToCanvas?: () => void;
  onRefresh: () => void;
  onStartEditing: () => void;
  onCancelEditing: () => void;
  onExecute: () => void;
  onExportWorkflow: () => void;
}

export default function WorkflowDetailHeader({
  protectedWorkflow = false,
  workflowId,
  workflowName,
  savedRevision,
  savedVersion,
  workflowDescription,
  isEditing,
  hasUnsavedChanges,
  isExecuting,
  onSave,
  autoSaveStatus,
  onOpenSettings,
  onReturnToCanvas,
  onRefresh,
  onStartEditing,
  onCancelEditing,
  onExecute,
  onExportWorkflow,
}: WorkflowDetailHeaderProps) {
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isCancelEditDialogOpen, setIsCancelEditDialogOpen] = useState(false);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const description = workflowDescription || 'No backend workflow description configured.';
  const saving = autoSaveStatus === 'saving';
  const status = saving
    ? 'Saving…'
    : autoSaveStatus === 'error'
      ? 'Save failed'
      : autoSaveStatus === 'blocked'
        ? 'Fix validation issues'
        : hasUnsavedChanges
          ? 'Unsaved changes'
          : 'Saved';

  return (
    <>
      <PageHeader
        className={cn(
          'sticky top-0 z-30 flex-row flex-wrap items-center gap-2 rounded-xl border bg-(--agency-surface-raised) px-3 py-2 shadow-sm lg:items-center [&_h1]:text-lg [&>div:first-child]:min-w-48 [&>div:last-child]:max-w-full [&>div:last-child]:pt-0',
          isEditing ? 'border-teal-500/70 shadow-teal-900/5' : 'border-(--agency-shell-border)'
        )}
        compact
        tone="workflow"
        title={
          <span className="flex min-w-0 items-center gap-2">
            <Link
              href="/workflows"
              aria-label="Back to workflows"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent"
            >
              <ArrowLeft size={16} />
            </Link>
            <span className="truncate" title={workflowName}>
              {workflowName}
            </span>
            <span
              role="status"
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold',
                isEditing
                  ? 'border-teal-500/35 bg-teal-500/10 text-teal-800 dark:text-teal-200'
                  : 'border-border text-muted-foreground'
              )}
            >
              {isEditing ? <Pencil size={13} /> : <Eye size={13} />}
              {isEditing ? 'Editing' : 'Viewing'}
            </span>
            {protectedWorkflow && <Badge variant="outline">Protected workflow</Badge>}
          </span>
        }
        actions={
          <div className="flex w-full flex-wrap items-center gap-1.5">
            {isEditing && (
              <span
                role="status"
                className={cn(
                  'text-xs font-medium text-muted-foreground',
                  (autoSaveStatus === 'blocked' || autoSaveStatus === 'error') && 'text-destructive'
                )}
              >
                {status}
              </span>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              title="Workflow details"
              aria-label="Workflow details"
              aria-expanded={isDescriptionExpanded}
              onClick={() => setIsDescriptionExpanded((value) => !value)}
            >
              <Info size={16} />
            </Button>
            {onReturnToCanvas && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onReturnToCanvas}
                aria-label="Back to canvas"
                title="Back to canvas"
              >
                <Workflow size={15} />
                <span className="hidden xl:inline">Canvas</span>
              </Button>
            )}
            {onOpenSettings && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onOpenSettings}
                aria-label="Open workflow settings"
                title="Open workflow settings"
              >
                <Settings2 size={15} />
                <span className="hidden xl:inline">Settings</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              aria-label={isEditing ? 'Cancel Edit' : 'Edit Workflow'}
              onClick={() => {
                if (isEditing) {
                  if (hasUnsavedChanges) {
                    setIsCancelEditDialogOpen(true);
                    return;
                  }
                  onCancelEditing();
                  return;
                }

                onStartEditing();
              }}
            >
              {isEditing ? <X size={15} /> : <Pencil size={15} />}
              {isEditing ? 'Cancel edit' : 'Edit'}
            </Button>
            {isEditing ? (
              <Button
                type="button"
                size="sm"
                variant="brand"
                aria-label="Save workflow"
                disabled={!hasUnsavedChanges || saving || autoSaveStatus === 'blocked'}
                onClick={onSave}
              >
                <Save size={15} /> Save
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="brand"
                onClick={onExecute}
                disabled={isExecuting}
              >
                <Play data-icon="inline-start" />
                {isExecuting ? 'Starting...' : 'Run Workflow'}
              </Button>
            )}

            <DropdownMenu>
              <TooltipProvider delayDuration={100} skipDelayDuration={0}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label="More workflow actions"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">More workflow actions</TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuItem onSelect={onRefresh}>
                    <RefreshCw />
                    Refresh workflow
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onExportWorkflow}>
                    <Download />
                    Export workflow
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                {!protectedWorkflow && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                      onSelect={() => setIsDeleteDialogOpen(true)}
                    >
                      <Trash2 />
                      Delete workflow
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {!protectedWorkflow && (
              <WorkflowDeleteAction
                workflowId={workflowId}
                workflowName={workflowName}
                redirectTo="/workflows"
                label="Delete Workflow"
                open={isDeleteDialogOpen}
                onOpenChange={setIsDeleteDialogOpen}
                trigger={null}
              />
            )}
          </div>
        }
      />
      {isDescriptionExpanded && (
        <div className="flex flex-wrap items-center gap-2 px-2 text-sm text-muted-foreground">
          <p className="w-full break-words">{description}</p>
          {savedRevision !== undefined && (
            <Badge variant="outline">
              Saved revision {savedRevision}
              {savedVersion && ' · v' + savedVersion}
            </Badge>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href={`/runs?workflowId=${encodeURIComponent(workflowId)}`}>Run history</Link>
          </Button>
        </div>
      )}
      <ConfirmActionDialog
        trigger={null}
        open={isCancelEditDialogOpen}
        onOpenChange={setIsCancelEditDialogOpen}
        title="Discard unsaved workflow changes?"
        description="This closes edit mode and removes changes that have not been saved to the backend."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onConfirm={onCancelEditing}
      />
    </>
  );
}
