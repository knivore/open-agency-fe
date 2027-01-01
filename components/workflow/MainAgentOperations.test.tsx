import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import MainAgentOperations from '@/components/workflow/MainAgentOperations';
import type { WorkflowMonitoringOperatorPayload } from '@/types/workflows';

const { listWorkflows, workspaceDailyReview } = vi.hoisted(() => ({
  listWorkflows: vi.fn(),
  workspaceDailyReview: vi.fn(),
}));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'owner' } } }) }));
vi.mock('@/lib/api/backend/memory', () => ({ memoriesApi: { workspaceDailyReview } }));
vi.mock('@/lib/api/backend/workflows', () => ({ workflowsApi: { listWorkflows } }));

function openPanel(enabled: boolean) {
  const monitoring = {
    enabled: true,
    is_main_agent_default_workflow: true,
    monitor_eligible: false,
    controls: { allow_self_monitoring: false },
    main_agent_runtime: {
      monitor_enabled: enabled,
      monitor_interval_seconds: 60,
      workflow_review_enabled: true,
      last_monitor_check: { at: '2026-12-31T21:04:00Z', ok: false },
      daily_summary_enabled: enabled,
      daily_learning_enabled: enabled,
      review_time: '00:15',
      timezone: 'Asia/Singapore',
      lookback_days: 3,
      automatic_context: enabled,
      history_message_threshold: 40,
      history_token_threshold: 8000,
      recent_messages: 12,
    },
  } as WorkflowMonitoringOperatorPayload;
  listWorkflows.mockResolvedValue({
    items: [
      { monitoring },
      {
        monitoring: {
          enabled: true,
          monitor_eligible: true,
          controls: { supervise_subagents: true },
        },
      },
      {
        monitoring: {
          enabled: true,
          monitor_eligible: true,
          controls: { supervise_subagents: false },
        },
      },
      { monitoring: { enabled: false } },
    ],
  });
  workspaceDailyReview.mockResolvedValue({
    target_date: '2026-12-31',
    items: [
      {
        sources: [{ messages: {}, workflows: {}, pending_suggestions: 2 }],
        queued_conversations: 1,
      },
    ],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MainAgentOperations monitoring={monitoring} isEditing={false} />
    </QueryClientProvider>
  );
  expect(listWorkflows).not.toHaveBeenCalled();
  expect(workspaceDailyReview).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('How the Main Agent works'));
}

describe('MainAgentOperations', () => {
  it('shows configured coverage and the latest nightly review when expanded', async () => {
    openPanel(true);
    expect(
      await screen.findByText(/2 of 4 visible workflows eligible · 1 with subagent supervision/)
    ).toBeVisible();
    expect(screen.getByText(/Last check failed/)).toBeVisible();
    expect(
      await screen.findByText(/2026-12-31 .*2 pending suggestions .*More to review/)
    ).toBeVisible();
    expect(screen.getByText(/00:15 .*Asia\/Singapore/)).toBeVisible();
    expect(screen.getByText(/40 messages or sooner/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Review suggestions' })).toHaveAttribute(
      'href',
      '/operations/memory'
    );
  });

  it('distinguishes disabled services from an empty review', async () => {
    vi.clearAllMocks();
    openPanel(false);
    expect(await screen.findByText('Hide details')).toBeInTheDocument();
    expect(screen.getByText('The background monitor is off.')).toBeVisible();
    expect(screen.getByText('Daily review is off.')).toBeVisible();
    expect(listWorkflows).not.toHaveBeenCalled();
    expect(workspaceDailyReview).not.toHaveBeenCalled();
  });
});
