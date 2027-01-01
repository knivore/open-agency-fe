import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import WorkflowDetailHeader from '@/components/workflow/WorkflowDetailHeader';

vi.mock('@/components/workflow/WorkflowDeleteAction', () => ({
  default: () => null,
}));

function renderHeader({
  hasUnsavedChanges = true,
  isEditing = true,
  protectedWorkflow = false,
} = {}) {
  const onCancelEditing = vi.fn();
  const onSave = vi.fn();
  render(
    <WorkflowDetailHeader
      workflowId="workflow-1"
      workflowName="Review workflow"
      workflowDescription="A workflow under review."
      isEditing={isEditing}
      protectedWorkflow={protectedWorkflow}
      hasUnsavedChanges={hasUnsavedChanges}
      onSave={onSave}
      isExecuting={false}
      onRefresh={vi.fn()}
      onStartEditing={vi.fn()}
      onCancelEditing={onCancelEditing}
      onExecute={vi.fn()}
      onExportWorkflow={vi.fn()}
    />
  );
  return { onCancelEditing, onSave };
}

describe('WorkflowDetailHeader', () => {
  it('labels edit mode and offers a real save action instead of starting a run', () => {
    const { onSave } = renderHeader();
    expect(screen.getByText('Editing')).toBeVisible();
    expect(screen.getByText('Unsaved changes')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save workflow' }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(screen.queryByText('Run after saving')).toBeNull();
  });

  it('keeps editing and export available for a protected workflow but removes deletion', async () => {
    renderHeader({ isEditing: false, hasUnsavedChanges: false, protectedWorkflow: true });
    expect(screen.getByText('Protected workflow')).toBeInTheDocument();
    expect(screen.getByText('Viewing')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit Workflow' })).toBeEnabled();
    fireEvent.keyDown(screen.getByRole('button', { name: 'More workflow actions' }), {
      key: 'Enter',
    });
    expect(await screen.findByRole('menuitem', { name: 'Export workflow' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Delete workflow' })).toBeNull();
  });

  it('uses the accessible confirmation dialog before discarding an editor draft', () => {
    const { onCancelEditing } = renderHeader();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Edit' }));
    expect(onCancelEditing).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { name: 'Discard unsaved workflow changes?' })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(onCancelEditing).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(onCancelEditing).toHaveBeenCalledOnce();
  });

  it('closes edit mode immediately when the draft is clean', () => {
    const { onCancelEditing } = renderHeader({ hasUnsavedChanges: false });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Edit' }));
    expect(onCancelEditing).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole('heading', { name: 'Discard unsaved workflow changes?' })
    ).not.toBeInTheDocument();
  });
});
