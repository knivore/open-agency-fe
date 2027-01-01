import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GraphCanvasProps } from '@/modules/react-flow-graph/GraphCanvas';
import type { WorkflowMonitoringOperatorPayload } from '@/types/workflows';
import WorkflowInvestigation from './WorkflowInvestigation';

const { getHealth, updateHealth } = vi.hoisted(() => ({
  getHealth: vi.fn(),
  updateHealth: vi.fn(),
}));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'owner' } } }) }));
vi.mock('@/lib/api/backend/workflows', () => ({
  mainAgentMonitorApi: { getHealth, updateHealth },
  workflowsApi: { listWorkflows: async () => ({ items: [] }) },
}));
vi.mock('@/lib/api/backend/memory', () => ({
  memoriesApi: { workspaceDailyReview: async () => ({ target_date: '2027-01-01', items: [] }) },
}));
vi.mock('../WorkflowGraphCanvas', () => ({ default: () => <div>Executable graph</div> }));
vi.mock('@xyflow/react', () => ({
  Handle: () => null,
  Position: { Left: 'left', Right: 'right' },
}));
vi.mock('@/modules/react-flow-graph/GraphCanvas', () => ({
  graphBuiltInToolbarActionIds: {},
  default: ({ document, readOnly, renderNode, onGraphChange }: GraphCanvasProps) => {
    expect(readOnly).toBe(true);
    expect(onGraphChange).toBeUndefined();
    expect(document?.edges).toHaveLength(8);
    const extent = Math.max(
      ...(document?.nodes ?? []).map((n) => (n.position?.x ?? 0) + (n.size?.width ?? 0))
    );
    returnGraphWidth(extent);
    return (
      <div>
        {document?.nodes.map((node) => (
          <div key={node.id}>
            {renderNode?.({
              node,
              selected: false,
              readOnly: true,
              validationIssues: [],
            })}
          </div>
        ))}
      </div>
    );
  },
}));

const returnGraphWidth = vi.fn();

const monitoring = {
  is_main_agent_default_workflow: true,
  controls: { allow_self_monitoring: false },
  main_agent_runtime: {
    monitor_enabled: true,
    monitor_interval_seconds: 60,
    automatic_context: true,
    history_message_threshold: 40,
    daily_learning_enabled: true,
    review_time: '00:15',
    timezone: 'Asia/Singapore',
  },
} as WorkflowMonitoringOperatorPayload;
const data = {
  enabled: true,
  can_edit: true,
  workflow_id: 'default',
  agent_id: 'main',
  monitor_self: true,
  monitor_agents: true,
  handoff_agent_ids: ['desk'],
  guardrail_count: 2,
  checked_at: '2027-01-01T12:00:00Z',
  lookback_seconds: 86400,
  agents: [
    {
      id: 'main',
      name: 'Jarvis',
      main: true,
      monitored: true,
      status: 'failed',
      issues: 1,
      last_issue: { source: 'tool', status: 'failed', at: '2027-01-01T11:00:00Z' },
    },
    { id: 'desk', name: 'Coder', main: false, monitored: true, status: 'idle', issues: 0 },
  ],
  tools: [
    { id: 'first', name: 'Read files', requires_approval: true, description: 'View a file' },
    { id: 'list', name: 'List executions', requires_approval: false, read_only: true },
  ],
  skills: [{ name: 'report', description: 'Summarize results', source: 'bundled' }],
  model: { name: 'Primary', model: 'demo', provider: 'ollama', context_window: 8192 },
  code_mode: { available: true, tool_ids: ['list'] },
};

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <WorkflowInvestigation
        readOnly
        workflow={{ id: 'default', name: 'Main Workflow', monitoring }}
        runs={[]}
        parameters={new URLSearchParams()}
      />
    </QueryClientProvider>
  );
}
describe('Main Workflow capabilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getHealth.mockResolvedValue(data);
  });
  it('opens on capability nodes, shows the evidence and returns to the executable design', async () => {
    show();
    expect(await screen.findByRole('button', { name: 'Capabilities' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Self-review' }));
    expect(await screen.findByText(/Tool call failed/i)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Tools and approvals' }));
    expect(await screen.findByText('Read files')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Daily learning' }));
    expect(await screen.findByText(/No review recorded for 2027-01-01/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    expect(screen.getByText('Executable graph')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Self-review' })).toBeNull();
  });
  it('saves a single setting on the active profile and never mutates the executable graph', async () => {
    updateHealth.mockResolvedValue({ ...data, monitor_agents: false });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Agent health' }));
    expect(await screen.findByText('Coder')).toBeVisible();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Monitor independent agents' }));
    await waitFor(() =>
      expect(updateHealth).toHaveBeenCalledWith({ workflow_id: 'default', monitor_agents: false })
    );
    expect(await screen.findByText('Monitoring settings saved.')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Monitor independent agents' })).not.toBeChecked();
  });
  it('separates the skill library, model and read operations eligible for Code Mode', async () => {
    show();
    expect(await screen.findByText(/demo/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    expect(await screen.findByText('Summarize results')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Code Mode' }));
    expect(screen.getByText('List executions')).toBeVisible();
    expect(screen.queryByText('Read files')).toBeNull();
  });
  it('shows when Code Mode is unavailable', async () => {
    getHealth.mockResolvedValue({ ...data, code_mode: { available: false, tool_ids: [] } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Code Mode' }));
    expect(await screen.findByText(/Code Mode is unavailable/)).toBeVisible();
  });
  it('filters by operation and grant and locates a skill beyond the first page', async () => {
    getHealth.mockResolvedValue({
      ...data,
      skills: Array.from({ length: 80 }, (_, i) => ({
        name: 'Guide ' + i,
        source: i === 79 ? 'reviewed' : 'local',
        description: 'Help with tasks',
      })),
    });
    show();
    expect(await screen.findByText(/Handoffs · Coder/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    expect(screen.queryByText('Guide 79')).toBeNull();
    fireEvent.change(screen.getByLabelText('Skill source'), { target: { value: 'reviewed' } });
    expect(screen.getByText('Guide 79')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Tools and approvals' }));
    fireEvent.change(screen.getByLabelText('Tool access'), { target: { value: 'approval' } });
    expect(screen.queryByText('List executions')).toBeNull();
    expect(screen.getByText('View a file')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Filter tools'), { target: { value: 'missing' } });
    expect(screen.getByText('No matching tools.')).toBeVisible();
  });
  it('fits two columns on phones and keeps the selected node when resizing', async () => {
    let resize: (() => void) | undefined;
    const media = {
      matches: false,
      addEventListener: (_: string, fn: () => void) => {
        resize = fn;
      },
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('matchMedia', () => media);
    try {
      show();
      fireEvent.click(await screen.findByRole('button', { name: 'Skills' }));
      expect(await screen.findByText('Summarize results')).toBeVisible();
      media.matches = true;
      await act(async () => resize?.());
      expect(returnGraphWidth).toHaveBeenLastCalledWith(364);
      expect(screen.getByRole('button', { name: 'Skills' })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('hides admin controls for read-only viewers', async () => {
    getHealth.mockResolvedValue({ ...data, can_edit: false });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Agent health' }));
    expect(await screen.findByText('Coder')).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
