import type { HTMLAttributes, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentCatalogPanel } from './links/DocumentCatalogPanel';
import MemoryWorkspace from '@/components/memory-app/MemoryWorkspace';
import type { MemoryCatalogResponse, MemoryRecord } from '@/types/memory';
import type { WorkflowDefinition } from '@/types/workflows';

const {
  agentsApi,
  conversationsApi,
  documentsApi,
  memoriesApi,
  pushMock,
  toast,
  usersApi,
  workflowsApi,
} = vi.hoisted(() => ({
  agentsApi: {
    listAgents: vi.fn(),
  },
  conversationsApi: {
    compactConversation: vi.fn(),
    listCompactPacks: vi.fn(),
    listConversations: vi.fn(),
  },
  documentsApi: {
    deleteDocument: vi.fn(),
  },
  memoriesApi: {
    addMemoryExclusion: vi.fn(),
    backfillCompactPacks: vi.fn(),
    backfillDailySummaries: vi.fn(),
    backfillEmbeddings: vi.fn(),
    createMemory: vi.fn(),
    decideLearningCandidate: vi.fn(),
    deleteDocumentMemories: vi.fn(),
    deleteMemory: vi.fn(),
    deleteMemoryExclusion: vi.fn(),
    listMemories: vi.fn(),
    listLearningCandidates: vi.fn(),
    controlWorkspaceDailyReview: vi.fn(),
    listMemoryCatalog: vi.fn(),
    runDailySummaries: vi.fn(),
    updateMemory: vi.fn(),
    workspaceDailyReview: vi.fn(),
  },
  pushMock: vi.fn(),
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  },
  usersApi: {
    getCurrentUser: vi.fn(),
  },
  workflowsApi: {
    addWorkflowMemoryLink: vi.fn(),
    createWorkflow: vi.fn(),
    listWorkflowMemoryLinks: vi.fn(),
    listWorkflows: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

vi.mock('@/lib/api/backend/agents', () => ({
  agentsApi,
}));

vi.mock('@/lib/api/backend/conversations', () => ({
  conversationsApi,
}));

vi.mock('@/lib/api/backend/documents', () => ({
  documentsApi,
}));

vi.mock('@/lib/api/backend/memory', () => ({
  memoriesApi,
}));

vi.mock('@/lib/api/backend/users', () => ({
  usersApi,
}));

vi.mock('@/lib/api/backend/workflows', () => ({
  workflowsApi,
}));

vi.mock('sonner', () => ({
  toast,
}));

vi.mock('@/components/app-shell/PageHeader', () => ({
  default: ({
    actions,
    description,
    title,
  }: {
    actions?: ReactNode;
    description?: string;
    title: string;
  }) => (
    <header>
      <h1>{title}</h1>
      {description ? <p>{description}</p> : null}
      {actions}
    </header>
  ),
}));

vi.mock('@/components/agent-app/StatePanels', () => ({
  EmptyCard: ({ title, description }: { title: string; description?: string }) => (
    <div>
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
    </div>
  ),
  ErrorAlert: ({ title, message }: { title: string; message: string }) => (
    <div>
      {title}: {message}
    </div>
  ),
  LoadingCard: ({ title }: { title: string }) => <div>{title} loading</div>,
}));

vi.mock('@/components/memory-app/DocumentIngestionControl', () => ({
  default: ({ onIngested }: { onIngested?: () => void }) => (
    <button type="button" onClick={onIngested}>
      Ingest mock document
    </button>
  ),
}));

vi.mock('@/components/library/shadcn/sheet', () => ({
  Sheet: ({ children, open }: { children: ReactNode; open: boolean }) =>
    open ? <div>{children}</div> : null,
  SheetContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SheetClose: ({ children }: { children: ReactNode }) => <>{children}</>,
  SheetDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  SheetHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SheetTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock('@/components/library/shadcn/tabs', () => ({
  Tabs: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsContent: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  TabsList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
}));

vi.mock('@/components/library/shadcn/badge', () => ({
  Badge: ({ children, ...props }: HTMLAttributes<HTMLSpanElement>) => (
    <span {...props}>{children}</span>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

it('stops and resumes an owner workspace receipt while retaining its existing suggestions', async () => {
  usersApi.getCurrentUser.mockResolvedValue({ id: 'review-owner', email: 'owner@example.test', roles: [] });
  agentsApi.listAgents.mockResolvedValue({ items: [] });
  conversationsApi.listConversations.mockResolvedValue({ items: [] });
  workflowsApi.listWorkflows.mockResolvedValue({ items: [] });
  memoriesApi.listMemories.mockResolvedValue({ items: [] });
  memoriesApi.listMemoryCatalog.mockResolvedValue(catalogResponse);
  const receipt = {
    target_date: '2026-12-12',
    timezone: 'UTC',
    page_budget: 1,
    items: [{
      workspace_id: 'Shipping',
      queued_conversations: 2,
      stopped: false,
      running: true,
      sources: [{
        conversation_id: 'shipping-a',
        title: 'Delivery briefing',
        summary_id: 'shipping-day',
        messages: { scanned: 16, pending: true },
        workflows: { scanned: 1, pending: false, findings_scanned: 1 },
        goal_monitor: { scanned: 4, pending: true },
        standalone_workflows: { scanned: 1, pending: false },
        pending_suggestions: 1,
      }],
    }],
  };
  memoriesApi.workspaceDailyReview.mockResolvedValue(receipt);
  memoriesApi.controlWorkspaceDailyReview.mockImplementation(async ({ stopped }) => {
    memoriesApi.workspaceDailyReview.mockResolvedValue({
      ...receipt,
      items: [{ ...receipt.items[0], stopped, running: !stopped }],
    });
    return { stopped, revision: stopped ? 1 : 2 };
  });
  memoriesApi.listLearningCandidates.mockResolvedValue({ items: [] });
  renderWorkspace();

  expect(memoriesApi.workspaceDailyReview).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Workspace learning review' }));
  expect(await screen.findByRole('heading', { name: 'Shipping' })).toBeVisible();
  expect(screen.getByText('Conversations queued for another pass (2)')).toBeVisible();
  expect(screen.getByText('Conversation events scanned (16) · More queued')).toBeVisible();
  expect(screen.getByText('Workflow records scanned (1) · Monitor observations (1)')).toBeVisible();
  expect(screen.getByText('Goal observations scanned (4) · More queued')).toBeVisible();
  expect(screen.getByText('Standalone workflow records scanned (1)')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Stop review' }));
  expect(await screen.findByText('Review stopped')).toBeVisible();
  expect(memoriesApi.controlWorkspaceDailyReview).toHaveBeenCalledWith({
    workspace_id: 'Shipping', target_date: '2026-12-12', stopped: true,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Resume review' }));
  expect(await screen.findByText('Review running')).toBeVisible();
  expect(memoriesApi.controlWorkspaceDailyReview).toHaveBeenCalledWith({
    workspace_id: 'Shipping', target_date: '2026-12-12', stopped: false,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review learning suggestions' }));
  await waitFor(() => expect(memoriesApi.listLearningCandidates).toHaveBeenCalledWith('shipping-day'));
});

it('opens suggestions from a goal monitor receipt without a conversation', async () => {
  usersApi.getCurrentUser.mockResolvedValue({ id: 'review-owner', email: 'owner@example.test', roles: [] });
  agentsApi.listAgents.mockResolvedValue({ items: [] });
  conversationsApi.listConversations.mockResolvedValue({ items: [] });
  workflowsApi.listWorkflows.mockResolvedValue({ items: [] });
  memoriesApi.listMemories.mockResolvedValue({ items: [] });
  memoriesApi.listMemoryCatalog.mockResolvedValue(catalogResponse);
  memoriesApi.workspaceDailyReview.mockResolvedValue({
    target_date: '2026-12-12', timezone: 'UTC', page_budget: 1,
    items: [{
      workspace_id: 'Operations', sources: [], queued_conversations: 0, stopped: false, running: false,
      goal_monitor: { summary_id: 'workspace-goals-review', scanned: 5, pending: false, pending_suggestions: 1 },
    }],
  });
  memoriesApi.listLearningCandidates.mockResolvedValue({ items: [] });
  renderWorkspace();

  fireEvent.click(await screen.findByRole('button', { name: 'Workspace learning review' }));
  expect(await screen.findByText('Goal monitor', { exact: true })).toBeVisible();
  expect(screen.getByText('Goal observations scanned (5)')).toBeVisible();
  expect(screen.queryByText(/Conversation events scanned/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Review learning suggestions' }));
  await waitFor(() => expect(memoriesApi.listLearningCandidates).toHaveBeenCalledWith('workspace-goals-review'));
});

it('loads owner learning evidence on demand and submits the exact reviewed version', async () => {
  const summary = {
    id: 'day-1',
    scope: 'conversation',
    memory_type: 'daily_summary',
    created_by_user_id: 'review-owner',
    content: 'Daily learning reviewed one message.',
    metadata: { learning_review: { status: 'pending_review' } },
    tags: [],
    sensitive: false,
  };
  const candidate = {
    id: 'suggestion-1',
    kind: 'memory',
    status: 'pending_review',
    version: 'a'.repeat(64),
    proposed_change: 'Use Launch Beacon as the rollout heading.',
    validation: 'Verify the heading in a fresh conversation.',
    evidence: [{ id: 'spoken-source', text: 'For future rollouts, please call the checklist Launch Beacon.' }],
    can_save: true,
    can_dismiss: true,
    revises_candidate_ids: ['original-suggestion'],
  };
  const original = {
    ...candidate,
    id: 'original-suggestion',
    status: 'superseded',
    proposed_change: 'Use Cedar as the rollout heading.',
    evidence: [],
    revises_candidate_ids: [],
    can_save: false,
    can_dismiss: false,
  };
  usersApi.getCurrentUser.mockResolvedValue({ id: 'review-owner', email: 'review@example.test', roles: [] });
  agentsApi.listAgents.mockResolvedValue({ items: [] });
  conversationsApi.listConversations.mockResolvedValue({ items: [] });
  workflowsApi.listWorkflows.mockResolvedValue({ items: [] });
  memoriesApi.listMemories.mockResolvedValue({ items: [summary] });
  memoriesApi.listMemoryCatalog.mockResolvedValue(catalogResponse);
  const lesson = {
    ...candidate,
    id: 'workflow-lesson',
    kind: 'lesson',
    proposed_change: 'Check why the workflow is waiting for approval.',
    evidence: [{
      id: 'execution:inventory-a',
      workflow_id: 'inventory',
      execution_id: 'inventory-a',
      type: 'workflow_finding',
      monitor_finding: { id: 'finding-a', category: 'approval_stall', severity: 'high', recorded_at: '2026-12-12T10:00:00Z' },
    }, {
      id: 'goal-monitor:goal-a-observation',
      type: 'goal_finding',
      goal_id: 'dispatch-goal',
      category: 'stalled_goal',
      severity: 'medium',
    }],
    can_save: false,
  };
  const workflow_progress = { scanned: 1, pending: true, findings_scanned: 1 };
  const message_progress = { scanned: 16, pending: true };
  memoriesApi.listLearningCandidates.mockResolvedValue({ items: [candidate, original, lesson], workflow_progress, message_progress });
  const saved = { ...candidate, status: 'saved', can_save: false, can_dismiss: false, saved_memory_id: 'saved-1' };
  memoriesApi.decideLearningCandidate.mockImplementation(async () => {
    memoriesApi.listLearningCandidates.mockResolvedValue({ items: [saved, original, lesson], workflow_progress, message_progress });
    return saved;
  });

  renderWorkspace();
  const review = await screen.findByRole('button', { name: 'Review learning suggestions' });
  expect(memoriesApi.listLearningCandidates).not.toHaveBeenCalled();
  fireEvent.click(review);
  expect(await screen.findByText(candidate.evidence[0].text)).toBeVisible();
  expect(screen.getByText('Scanned 16 conversation events. More events are queued for review.')).toBeVisible();
  expect(screen.getByText('Scanned 1 workflow record. Monitor observations (1). More records are queued for review.')).toBeVisible();
  expect(screen.getByText('Monitor observation · approval stall · high severity')).toBeVisible();
  expect(screen.getByRole('link', { name: 'View goal' })).toHaveAttribute('href', '/goals/dispatch-goal');
  expect(screen.getByRole('link', { name: 'View workflow run' })).toHaveAttribute('href', '/runs/inventory-a');
  const proposal = screen.getByText(candidate.proposed_change, { exact: true }).parentElement;
  if (!proposal) throw new Error('Learning suggestion card not found');
  expect(within(proposal).getByText(/Earlier suggestion was.*Cedar/)).toBeVisible();
  const earlier = screen.getByText(original.proposed_change, { exact: true }).parentElement;
  if (!earlier) throw new Error('Original suggestion card not found');
  expect(within(earlier).getByText('Superseded')).toBeVisible();
  expect(within(earlier).queryByRole('button', { name: 'Save preference' })).toBeNull();
  fireEvent.click(within(proposal).getByRole('button', { name: 'Save preference' }));
  expect(await within(proposal).findByText('Saved preference')).toBeVisible();
  expect(screen.getByText('Scanned 1 workflow record. Monitor observations (1). More records are queued for review.')).toBeVisible();
  expect(memoriesApi.decideLearningCandidate).toHaveBeenCalledWith('day-1', 'suggestion-1', {
    decision: 'save',
    version: candidate.version,
  });
});

function renderWorkspace() {
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryWorkspace />
    </QueryClientProvider>
  );
}

const workflow: WorkflowDefinition = {
  id: 'workflow-1',
  name: 'Main Workflow',
  agent_definitions: [{ id: 'agent-1', name: 'Agent One', role: 'Plan' }],
  task_definitions: [
    {
      id: 'task-1',
      name: 'Task One',
      description: 'Task',
      agent_id: 'agent-1',
    },
  ],
};

const memoryItems: MemoryRecord[] = [
  {
    id: 'memory-manual',
    scope: 'workspace',
    content: 'Manual workspace fact',
    summary: 'Manual fact',
    tags: ['manual'],
    sensitive: false,
    source: 'manual',
    memory_type: 'fact',
    status: 'active',
    importance: 60,
    updated_at: '2026-05-20T00:00:00.000Z',
  },
  {
    id: 'memory-summary',
    scope: 'conversation',
    content: 'Daily summary body',
    summary: 'Daily summary',
    tags: ['summary'],
    sensitive: false,
    source: 'daily_summary',
    memory_type: 'daily_summary',
    status: 'active',
    source_conversation_id: 'conversation-1',
    summary_date: '2026-05-20',
    updated_at: '2026-05-20T01:00:00.000Z',
  },
  {
    id: 'memory-run-summary',
    scope: 'workflow',
    content: 'Run summary body',
    summary: 'Run summary',
    tags: ['run'],
    sensitive: false,
    source: 'run_summary',
    memory_type: 'run_summary',
    status: 'active',
    source_execution_id: 'execution-1',
    workflow_id: 'workflow-1',
    updated_at: '2026-05-20T02:00:00.000Z',
  },
  {
    id: 'pack-old',
    scope: 'conversation',
    content: 'Old compact pack',
    summary: 'Old compact',
    tags: ['handoff'],
    sensitive: true,
    source: 'compact_tool',
    memory_type: 'context_pack',
    status: 'superseded',
    source_conversation_id: 'conversation-1',
    updated_at: '2026-05-20T03:00:00.000Z',
  },
  {
    id: 'pack-new',
    scope: 'conversation',
    content: 'New compact pack',
    summary: 'New compact',
    tags: ['handoff'],
    sensitive: false,
    source: 'compact_tool',
    memory_type: 'context_pack',
    status: 'active',
    source_conversation_id: 'conversation-1',
    supersedes_memory_id: 'pack-old',
    updated_at: '2026-05-20T04:00:00.000Z',
  },
  {
    id: 'document-memory',
    scope: 'workflow',
    content: 'Document chunk',
    summary: 'Document chunk',
    tags: ['document'],
    sensitive: false,
    source: 'document_upload',
    memory_type: 'archive',
    status: 'active',
    workflow_id: 'workflow-1',
    metadata: {
      document_id: 'document-1',
      filename: 'policy.md',
    },
    embedding_model_profile_id: 'embed-profile',
    embedding_model: 'text-embedding',
    embedding_dimensions: 1536,
    embedded_at: '2026-05-20T05:00:00.000Z',
    updated_at: '2026-05-20T05:00:00.000Z',
  },
];

const catalogResponse: MemoryCatalogResponse = {
  groups: [
    {
      key: 'documents',
      label: 'Documents',
      count: 1,
      items: [
        {
          id: 'document-1',
          refType: 'memory_collection',
          label: 'policy.md',
          summary: 'policy.md',
          preview: 'Document chunk',
          memoryType: 'archive',
          source: 'document_upload',
          scope: 'workflow',
          status: 'active',
          tags: ['document'],
          sensitive: false,
          documentId: 'document-1',
          documentFilename: 'policy.md',
          memoryIds: ['document-memory'],
          chunkCount: 1,
          embedded: true,
          canLink: true,
          excluded: false,
          excludedFor: [],
        },
      ],
    },
  ],
};

describe('MemoryWorkspace', () => {
  beforeEach(() => {
    window.localStorage.clear();
    usersApi.getCurrentUser.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      roles: ['admin'],
    });
    agentsApi.listAgents.mockResolvedValue({
      items: [{ id: 'agent-1', name: 'Agent One', role: 'Plan' }],
    });
    conversationsApi.listConversations.mockResolvedValue({
      items: [
        {
          id: 'conversation-1',
          title: 'Memory planning',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-20T00:00:00.000Z',
          updated_at: '2026-05-20T00:00:00.000Z',
        },
      ],
    });
    conversationsApi.listCompactPacks.mockResolvedValue({ items: [memoryItems[4]] });
    documentsApi.deleteDocument.mockResolvedValue({
      deleted: true,
      document_id: 'document-1',
      upload_mode: 'vector',
      document_status: 'deleted',
      memory_ids: ['memory-1'],
      deleted_memory_count: 1,
    });
    memoriesApi.listMemories.mockResolvedValue({ items: memoryItems });
    memoriesApi.listMemoryCatalog.mockResolvedValue(catalogResponse);
    memoriesApi.createMemory.mockResolvedValue(memoryItems[0]);
    memoriesApi.updateMemory.mockResolvedValue(memoryItems[0]);
    memoriesApi.backfillCompactPacks.mockResolvedValue({
      status: 'ok',
      processed: 1,
      created: 1,
      skipped: 0,
      failed: 0,
      results: [],
      progress: { completed_steps: 1, failed_steps: 0, events: [] },
    });
    workflowsApi.createWorkflow.mockResolvedValue({ ...workflow, id: 'workflow-created' });
    workflowsApi.listWorkflowMemoryLinks.mockResolvedValue({ workflowId: 'workflow-1', items: [] });
    workflowsApi.listWorkflows.mockResolvedValue({ items: [workflow] });
  });

  it('renders browse filters and opens the memory drawer with lineage', async () => {
    const { container } = renderWorkspace();

    expect(await screen.findByRole('heading', { name: 'Agent Memory Ops' })).toBeInTheDocument();
    expect(container.querySelector('#filter-source')).toBeInTheDocument();
    expect(container.querySelector('#filter-mode')).toBeInTheDocument();
    expect(container.querySelector('#filter-sensitive')).toBeInTheDocument();
    expect(container.querySelector('#filter-embedding')).toBeInTheDocument();
    expect(container.querySelector('#filter-document')).toBeInTheDocument();

    fireEvent.change(container.querySelector('#filter-document') as HTMLInputElement, {
      target: { value: 'policy.md' },
    });
    expect(screen.getByText('Document chunk')).toBeInTheDocument();
    expect(screen.queryByText('Manual fact')).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /open/i })[0]);
    expect(await screen.findByText('Source and lineage')).toBeInTheDocument();
    expect(screen.getByText('Superseded by')).toBeInTheDocument();
  });

  it('keeps expert filters collapsed and applies a quick memory view', async () => {
    const { container } = renderWorkspace();

    expect(await screen.findByRole('heading', { name: 'Agent Memory Ops' })).toBeInTheDocument();
    const advancedFilters = screen.getByText('More filters').closest('details');
    expect(advancedFilters).not.toHaveAttribute('open');
    expect(screen.getByRole('button', { name: 'Open Document chunk' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Memory view'), {
      target: { value: 'missing_embedding' },
    });

    expect(screen.queryByRole('button', { name: 'Open Document chunk' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear 1' })).toBeInTheDocument();
    expect(container.querySelector('#filter-embedding')).toHaveValue('missing');
  });

  it('selects records and confirms a bulk archive without deleting them', async () => {
    renderWorkspace();

    expect(await screen.findByRole('heading', { name: 'Agent Memory Ops' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Manual fact' }));
    expect(screen.getByText('1 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Archive selected' }));
    expect(screen.getByRole('heading', { name: 'Archive 1 memories?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Archive memories' }));

    await waitFor(() => {
      expect(memoriesApi.updateMemory).toHaveBeenCalledWith('memory-manual', {
        confirmed: true,
        patch: { status: 'archived' },
      });
    });
    expect(memoriesApi.deleteMemory).not.toHaveBeenCalled();
  });

  it('creates focused manual memory records from the create tab', async () => {
    renderWorkspace();

    expect(await screen.findByRole('heading', { name: 'Agent Memory Ops' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add decision' }));
    fireEvent.change(screen.getByLabelText('Decision summary'), {
      target: { value: 'Use catalog-backed memory links' },
    });
    fireEvent.change(screen.getByLabelText('Decision details'), {
      target: { value: 'Persist memory links through workflow metadata.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));

    await waitFor(() => {
      expect(memoriesApi.createMemory).toHaveBeenCalledWith(
        expect.objectContaining({
          memory: expect.objectContaining({
            scope: 'user',
            memory_type: 'decision',
            summary: 'Use catalog-backed memory links',
          }),
        })
      );
    });
  });

  it('requires the selected custom scope to have a binding and sends the workspace ID', async () => {
    renderWorkspace();
    fireEvent.click(await screen.findByRole('button', { name: 'Advanced custom' }));
    fireEvent.change(screen.getByLabelText('Content'), { target: { value: 'Test note' } });
    const scope = screen.getByLabelText('Scope');
    const save = screen.getByRole('button', { name: 'Save custom memory' });
    for (const value of ['workflow', 'conversation', 'workspace']) {
      fireEvent.change(scope, { target: { value } });
      expect(save).toBeDisabled();
    }
    fireEvent.change(screen.getByLabelText('Workspace ID'), { target: { value: ' team-1 ' } });
    fireEvent.click(save);
    await waitFor(() => {
      expect(memoriesApi.createMemory).toHaveBeenCalledWith(
        expect.objectContaining({
          memory: expect.objectContaining({ scope: 'workspace', workspace_id: 'team-1' }),
        })
      );
    });
  });

  it('prevents competing memory writes and retains the draft after a failed save', async () => {
    let failSave!: (error: Error) => void;
    memoriesApi.createMemory.mockImplementationOnce(
      () => new Promise((_, reject) => { failSave = reject; })
    );
    renderWorkspace();
    await screen.findByRole('heading', { name: 'Agent Memory Ops' });
    fireEvent.click(screen.getByRole('button', { name: 'Add decision' }));
    fireEvent.change(screen.getByLabelText('Decision summary'), { target: { value: 'Keep evidence' } });
    fireEvent.change(screen.getByLabelText('Decision details'), { target: { value: 'Retain provenance.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save decision' }));

    expect(screen.getByLabelText('Decision summary')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Saving...' }));
    expect(memoriesApi.createMemory).toHaveBeenCalledOnce();

    await act(async () => failSave(new Error('Memory write failed')));
    expect(await screen.findByText('Memory write failed')).toBeInTheDocument();
    expect(screen.getByLabelText('Decision summary')).toHaveValue('Keep evidence');
    expect(screen.getByRole('button', { name: 'Save decision' })).toBeEnabled();
  });

  it('shows document groups in the ingest tab', async () => {
    renderWorkspace();

    expect(await screen.findByText('Uploaded document groups')).toBeInTheDocument();
    expect(await screen.findByText('policy.md')).toBeInTheDocument();
    expect(screen.getAllByText('Embedded').length).toBeGreaterThan(0);
  });

  it('clears the previous agent or task when linking a document to another workflow', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    workflowsApi.addWorkflowMemoryLink.mockResolvedValue({ items: [] });
    render(
      <QueryClientProvider client={client}>
        <DocumentCatalogPanel
          workflows={[workflow, { id: 'workflow-2', name: 'Another workflow' }]}
          onOpenMemory={vi.fn()}
        />
      </QueryClientProvider>
    );

    const picker = screen.getByLabelText('Link target workflow');
    const target = screen.getByLabelText('Link target');
    expect(target).toBeDisabled();
    fireEvent.change(picker, { target: { value: workflow.id } });
    fireEvent.change(target, { target: { value: 'agent:agent-1' } });
    fireEvent.change(picker, { target: { value: 'workflow-2' } });
    expect(target).toHaveValue('workflow:');
    fireEvent.click(await screen.findByRole('button', { name: 'Link' }));
    await waitFor(() => {
      expect(workflowsApi.addWorkflowMemoryLink).toHaveBeenCalledWith('workflow-2', {
        targetType: 'workflow',
        targetId: null,
        refType: 'memory_collection',
        refId: 'document-1',
      });
    });
  });

  it('supports compact pack actions and admin backfill controls', async () => {
    const { container } = renderWorkspace();

    expect(await screen.findByText('Compact a conversation')).toBeInTheDocument();
    fireEvent.change(container.querySelector('#compact-conversation') as HTMLSelectElement, {
      target: { value: 'conversation-1' },
    });

    await waitFor(() => {
      expect(conversationsApi.listCompactPacks).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({ include_superseded: true })
      );
    });
    expect((await screen.findAllByText('New compact')).length).toBeGreaterThan(0);
    expect(await screen.findByRole('button', { name: 'Use in chat' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Workflow' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Workflow' }));
    await waitFor(() => {
      expect(workflowsApi.createWorkflow).toHaveBeenCalled();
      expect(pushMock).toHaveBeenCalledWith('/workflows/workflow-created');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Run backfill' }));
    await waitFor(() => {
      expect(memoriesApi.backfillCompactPacks).toHaveBeenCalledWith(
        expect.objectContaining({ dry_run: true, skip_existing: true })
      );
    });
  });

  it('renders summaries and maintenance review surfaces', async () => {
    renderWorkspace();

    expect((await screen.findAllByText('Daily summaries')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Run summaries').length).toBeGreaterThan(0);
    expect(screen.getByText('Daily summary admin actions')).toBeInTheDocument();

    expect(await screen.findByText('Vector retrieval')).toBeInTheDocument();
    expect(screen.getByText('Sensitive memories')).toBeInTheDocument();
    expect(screen.getByText('Superseded compact packs')).toBeInTheDocument();
    expect(screen.getByText('Orphaned document chunks')).toBeInTheDocument();
  });
});
