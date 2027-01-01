import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GraphCanvasProps } from '@/modules/react-flow-graph/GraphCanvas';
import type { WorkflowMonitoringOperatorPayload } from '@/types/workflows';
import WorkflowInvestigation from './WorkflowInvestigation';

const { daily, candidates, listWorkflows, getHealth, updateHealth } = vi.hoisted(() => ({
  daily: vi.fn(),
  candidates: vi.fn(),
  listWorkflows: vi.fn(),
  getHealth: vi.fn(),
  updateHealth: vi.fn(),
}));
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'owner' } } }) }));
vi.mock('@/lib/api/backend/workflows', () => ({
  mainAgentMonitorApi: { getHealth, updateHealth },
  workflowsApi: { listWorkflows },
}));
vi.mock('@/lib/api/backend/memory', () => ({
  memoriesApi: { workspaceDailyReview: daily, listLearningCandidates: candidates },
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
    expect(document?.edges.length).toBeGreaterThanOrEqual(11);
    expect(document?.nodes.length).toBe(16);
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

const { createConversation, postMessage } = vi.hoisted(() => ({
  createConversation: vi.fn(),
  postMessage: vi.fn(),
}));
vi.mock('@/lib/api/backend/conversations', () => ({
  conversationsApi: { createConversation, postMessage },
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
    daily.mockResolvedValue({ target_date: '2027-01-01', items: [] });
    listWorkflows.mockResolvedValue({ items: [] });
    getHealth.mockResolvedValue(data);
  });
  it('shows backend resources separately from endpoints and requires a saved catalog grant', async () => {
    const model_management = {
      version: 3,
      profile_id: 'profile',
      nightly: true,
      deployment: 'auto',
      local_only: false,
      schedule: '00:15 UTC',
      remote: [],
      host: {
        os: 'Linux',
        architecture: 'arm64',
        container: true,
        memory_mib: 8192,
        accelerators: [],
        launcher: {
          os: 'macOS',
          architecture: 'arm64',
          accelerators: [{ name: 'Apple M2 Ultra', total_mib: 65536, memory_type: 'unified' }],
        },
      },
      assignments: [{ role: 'main', model: 'server-model', kind: 'endpoint', permitted: true }],
      connections: [
        {
          grant: 'approved-id',
          name: 'Dedicated inference',
          kind: 'endpoint',
          status: 'paused',
          count: 0,
        },
        {
          grant: 'local-id',
          name: 'Ollama',
          kind: 'local',
          status: 'stale',
          count: 2,
          changed: ['qwen:8b'],
        },
      ],
    };
    getHealth.mockResolvedValue({ ...data, model_management });
    updateHealth.mockResolvedValue({
      ...data,
      model_management: { ...model_management, version: 4 },
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Model management' }));
    expect(await screen.findByText(/Linux · arm64/)).toBeVisible();
    expect(screen.getByText(/Apple M2 Ultra/)).toHaveTextContent('64.0 GiB unified memory');
    expect(screen.getByText(/server-model/)).toBeVisible();
    expect(screen.getByText(/qwen:8b/)).toBeVisible();
    const consent = screen.getByLabelText('Check Dedicated inference');
    expect(consent).not.toBeChecked();
    fireEvent.click(consent);
    fireEvent.change(screen.getByLabelText('Deployment'), { target: { value: 'cloud' } });
    expect(screen.getByRole('button', { name: 'Check now' })).toBeDisabled();
    expect(updateHealth).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save discovery settings' }));
    await waitFor(() =>
      expect(updateHealth).toHaveBeenCalledWith({
        workflow_id: 'default',
        model_management: {
          action: 'configure',
          version: 3,
          profile_id: 'profile',
          nightly: true,
          deployment: 'cloud',
          remote: ['approved-id'],
        },
      })
    );
  });
  it('requires separate NVIDIA consent and clears cloud access on local selection', async () => {
    const improvements = {
      version: 5,
      profile_id: 'profile',
      level: 'supervised',
      choices: [
        { id: 'one', name: 'Builder', model: 'big' },
        { id: 'two', name: 'Inspector', model: 'small' },
      ],
      policy: {
        level: 'supervised',
        coder: 'one',
        reviewer: 'two',
        attempts: 2,
        areas: ['code'],
        activate: false,
        proactive: false,
        connectivity: 'local',
        cloud_profiles: [],
        nvidia: false,
        review_model: 'assigned',
      },
      access: {
        nvidia_ready: true,
        remote: [{ grant: 'cloud-key', name: 'Coder remote', model: 'astra' }],
      },
      active: {},
      targets: [],
      history: [],
    };
    getHealth.mockResolvedValue({ ...data, improvements });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Autonomy and approvals' }));
    const mode = await screen.findByLabelText('Model connectivity');
    expect(mode).toHaveValue('local');
    expect(screen.queryByLabelText('Allow NVIDIA hosted reviews')).toBeNull();
    fireEvent.change(mode, { target: { value: 'hybrid' } });
    fireEvent.click(screen.getByLabelText('Coder remote · astra'));
    expect(screen.getByLabelText('Allow NVIDIA hosted reviews')).not.toBeChecked();
    fireEvent.click(screen.getByLabelText('Allow NVIDIA hosted reviews'));
    fireEvent.change(screen.getByLabelText('Evaluation model'), { target: { value: 'nemotron' } });
    expect(screen.getByLabelText('Activate approved rules for all users')).toBeDisabled();
    fireEvent.change(mode, { target: { value: 'local' } });
    expect(screen.getByLabelText('Evaluation model')).toHaveValue('assigned');
    fireEvent.change(mode, { target: { value: 'hybrid' } });
    expect(screen.getByLabelText('Coder remote · astra')).not.toBeChecked();
    expect(screen.getByLabelText('Allow NVIDIA hosted reviews')).not.toBeChecked();
    expect(updateHealth).not.toHaveBeenCalled();
  });
  it('runs a saved comparison separately from activation and renders its evidence', async () => {
    const improvements = {
      version: 5,
      profile_id: 'profile',
      level: 'supervised',
      choices: [],
      access: { nvidia_ready: true, remote: [] },
      policy: {
        level: 'supervised',
        coder: 'one',
        reviewer: 'two',
        attempts: 2,
        areas: ['code'],
        connectivity: 'hybrid',
        review_model: 'gemma',
        nvidia: true,
        activate: false,
      },
      active: {},
      targets: [],
      history: [],
    };
    getHealth.mockResolvedValue({ ...data, improvements });
    const benchmark = {
      at: '2027-01-01T10:00:00Z',
      status: 'incomplete',
      reviewer: 'two',
      results: {
        gemma: {
          score: 2,
          model: 'gemma4:12b',
          tokens: 1050,
          status: 'completed',
          elapsed_ms: 15200,
          cases: [],
        },
        nemotron: {
          score: 0,
          model: 'nemotron',
          tokens: 0,
          status: 'unavailable',
          elapsed_ms: 1000,
          cases: [],
        },
      },
    };
    updateHealth.mockResolvedValue({
      ...data,
      improvements: { ...improvements, version: 6, benchmark },
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Improve' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Compare Gemma and Nemotron' }));
    expect(await screen.findByText(/2 \/ 2 correct/)).toBeVisible();
    expect(screen.getByText(/Unavailable · retry required/)).toBeVisible();
    expect(updateHealth).toHaveBeenCalledWith({
      workflow_id: 'default',
      improvement: { action: 'benchmark', profile_id: 'profile', version: 5 },
    });
  });
  it('configures separate agents and sends the versioned policy only on save', async () => {
    const improvements = {
      version: 4,
      profile_id: 'profile',
      choices: [
        { id: 'one', name: 'Builder', model: 'big' },
        { id: 'two', name: 'Inspector', model: 'small' },
      ],
      policy: {
        level: 'manual',
        coder: null,
        reviewer: null,
        attempts: 2,
        areas: ['code'],
        activate: false,
        proactive: false,
      },
      active: {},
      targets: [],
      history: [],
    };
    getHealth.mockResolvedValue({ ...data, improvements });
    updateHealth.mockResolvedValue({ ...data, improvements: { ...improvements, version: 5 } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Autonomy and approvals' }));
    const level = await screen.findByLabelText('Autonomy level');
    expect(level).toHaveValue('manual');
    fireEvent.change(level, { target: { value: 'supervised' } });
    fireEvent.change(screen.getByLabelText('Coder agent'), { target: { value: 'one' } });
    expect(screen.getByRole('button', { name: 'Save policy' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Reviewer agent'), { target: { value: 'two' } });
    expect(updateHealth).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save policy' }));
    await waitFor(() =>
      expect(updateHealth).toHaveBeenCalledWith({
        workflow_id: 'default',
        improvement: {
          action: 'configure',
          profile_id: 'profile',
          version: 4,
          policy: {
            ...improvements.policy,
            level: 'supervised',
            coder: 'one',
            reviewer: 'two',
          },
        },
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(screen.queryByLabelText('Coder agent')).toBeNull();
  });
  it('shows the exact candidate and activates only its reviewed version', async () => {
    const member = { id: 'a', name: 'Agent', model: 'local' };
    const vote = { decision: 'approve', reason: 'The case and controls pass.' };
    const improvements = {
      profile_id: 'profile',
      version: 9,
      level: 'assisted',
      choices: [],
      policy: {
        level: 'assisted',
        coder: 'one',
        reviewer: 'two',
        attempts: 1,
        areas: [],
        activate: false,
        proactive: false,
      },
      targets: [{ id: 'weather', area: 'code', title: 'Screen filter', advanced: false }],
      history: [],
      active: {},
      latest: {
        digest: 'rev1',
        target: 'weather',
        status: 'pending',
        at: '2027-01-01T10:00:00Z',
        tokens: 90,
        level: 'assisted',
        team: { coder: member, reviewer: member, main: member },
        rounds: [
          {
            digest: 'rev1',
            expression: "'weather' in words",
            checks: [{ name: 'Holdout', passed: true }],
            reviewer: vote,
            main: vote,
          },
        ],
      },
    };
    getHealth.mockResolvedValue({ ...data, improvements });
    updateHealth.mockResolvedValue({
      ...data,
      improvements: { ...improvements, latest: null, version: 10 },
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Improve' }));
    expect(await screen.findByText("'weather' in words")).toBeVisible();
    expect(screen.getByText('Holdout passed')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Approve and activate for all users' }));
    await waitFor(() =>
      expect(updateHealth).toHaveBeenCalledWith({
        workflow_id: 'default',
        improvement: {
          action: 'accept',
          digest: 'rev1',
          profile_id: 'profile',
          version: 9,
        },
      })
    );
    expect(await screen.findByRole('button', { name: 'Start review' })).toBeVisible();
  });
  it('delegates a free-form change for review without opening a coding session', async () => {
    const improvements = {
      profile_id: 'p',
      version: 3,
      level: 'assisted',
      policy: {
        level: 'assisted',
        coder: 'x',
        reviewer: 'y',
        attempts: 2,
        areas: [],
        activate: false,
        proactive: false,
      },
      choices: [],
      history: [],
      active: {},
      targets: [],
    };
    getHealth.mockResolvedValue({ ...data, improvements });
    updateHealth.mockResolvedValue({ ...data, improvements: { ...improvements, version: 4 } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Voice and chat' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Propose change' }));
    fireEvent.change(screen.getByLabelText(/What should change/), {
      target: { value: 'Fix the report header' },
    });
    fireEvent.change(screen.getByLabelText(/How to verify/), {
      target: { value: 'Long titles wrap' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delegate draft' }));
    await waitFor(() =>
      expect(updateHealth).toHaveBeenCalledWith({
        workflow_id: 'default',
        improvement: {
          profile_id: 'p',
          version: 3,
          action: 'draft',
          brief: {
            kind: 'code',
            name: 'Voice and chat',
            goal: 'Fix the report header',
            test: 'Long titles wrap',
          },
        },
      })
    );
    expect(createConversation).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });
  it('keeps delegation controls out of viewer accounts', async () => {
    getHealth.mockResolvedValue({
      ...data,
      can_edit: false,
      improvements: { version: 1, level: 'assisted' },
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Reviewer' }));
    expect(await screen.findByText(/Only administrators/)).toBeVisible();
    expect(screen.queryByLabelText('Reviewer agent')).toBeNull();
  });
  it('opens on capability nodes, shows the evidence and returns to the executable design', async () => {
    show();
    expect(await screen.findByRole('button', { name: 'Design' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Self-review' }));
    expect(await screen.findByText(/Tool call failed/i)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Tools and approvals' }));
    expect(await screen.findByText('Read files')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Daily learning' }));
    expect(await screen.findByText(/No review recorded for 2027-01-01/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Workflow steps' }));
    expect(screen.getByText('Executable graph')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Live' }));
    expect(screen.getByRole('button', { name: 'Workflow steps' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Self-review' })).toBeVisible();
  });
  it('saves a single setting on the active profile and never mutates the executable graph', async () => {
    updateHealth.mockResolvedValue({ ...data, monitor_agents: false });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Agent health' }));
    expect(
      within(await screen.findByRole('list', { name: 'Observed agents' })).getByText('Coder')
    ).toBeVisible();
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
  it('distinguishes predicted routes from receipts and drills into a tool without sending', async () => {
    getHealth.mockResolvedValue({
      ...data,
      decisions: [
        {
          id: 'trace',
          at: data.checked_at,
          count: 1,
          route: {
            mode: 'selected_tools',
            groups: ['files'],
            shadow: true,
            confidence: 0.8,
            reason: 'accepted',
          },
          events: [{ kind: 'tool_failed', tool_id: 'first', at: data.checked_at }],
        },
      ],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Run' }));
    expect(await screen.findByText(/Shadow prediction/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect Read files' }));
    expect(screen.getByLabelText('Filter tools')).toHaveValue('first');
    expect(createConversation).not.toHaveBeenCalled();
  });
  it('compares scheduled checks to a fresh test and submits an explicit change with acceptance criteria', async () => {
    const check = {
      id: 'page',
      title: 'Page intent',
      expectation: 'Keep weather outside the dashboard.',
      passed: true,
    };
    getHealth.mockResolvedValue({
      ...data,
      checks: [check],
      scheduled_checks: [{ ...check, passed: false }],
    });
    createConversation.mockResolvedValue({ id: 'review' });
    postMessage.mockResolvedValue({});
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Improve' }));
    expect(await screen.findByText(/Last scan failed/)).toBeVisible();
    const count = getHealth.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Run checks' }));
    await waitFor(() => expect(getHealth.mock.calls.length).toBeGreaterThan(count));
    fireEvent.click(screen.getByRole('button', { name: 'Propose change' }));
    expect(screen.getByLabelText(/How to verify/)).toHaveValue(check.expectation);
    expect(postMessage).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/What should change/), {
      target: { value: 'Fix page routing' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send for review' }));
    await waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith(
        'review',
        expect.objectContaining({
          response_mode: 'async',
          message: expect.objectContaining({
            plain_text: expect.stringContaining(check.expectation),
          }),
        })
      )
    );
    expect(await screen.findByText(/Open review chat/)).toBeVisible();
  });
  it('opens a pinned tool, its supporting skill and the monitored workflow policy', async () => {
    getHealth.mockResolvedValue({ ...data, tools: [{ ...data.tools[1], skills: ['report'] }] });
    listWorkflows.mockResolvedValue({
      items: [
        {
          id: 'audit',
          name: 'Audit',
          monitoring: {
            monitor_eligible: true,
            level: 'full',
            controls: { excluded_task_ids: ['transfer'] },
          },
        },
      ],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Code Mode' }));
    fireEvent.click(await screen.findByRole('button', { name: 'List executions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skill · report' }));
    expect(screen.getByLabelText('Filter skills')).toHaveValue('report');
    expect(screen.getByRole('button', { name: 'Tool · List executions' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Workflow monitoring' }));
    fireEvent.click(await screen.findByText('Audit'));
    expect(await screen.findByText(/Excluded steps · transfer/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Inspect graph' })).toHaveAttribute(
      'href',
      '/workflows/audit'
    );
  });
  it('keeps a nightly suggestion in its workspace and can send an isolated coding task', async () => {
    daily.mockResolvedValue({
      target_date: '2027-01-01',
      items: [
        {
          workspace_id: 'w',
          sources: [
            {
              title: 'Failures',
              summary_id: 's',
              pending_suggestions: 1,
              messages: {},
              workflows: {},
            },
          ],
        },
      ],
    });
    candidates.mockResolvedValue({
      items: [
        {
          id: 'c',
          kind: 'lesson',
          status: 'pending_review',
          proposed_change: 'Repair the lookup',
          validation: 'Compare two fixtures',
          evidence: [],
        },
      ],
    });
    createConversation.mockResolvedValue({ id: 'coding' });
    postMessage.mockResolvedValue({});
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Improve' }));
    fireEvent.click(await screen.findByRole('button', { name: /1. Learn/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Review learning suggestions' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Propose change' }));
    expect(screen.getByLabelText(/What should change/)).toHaveValue('Repair the lookup');
    expect(screen.getByLabelText(/How to verify/)).toHaveValue('Compare two fixtures');
    expect(createConversation).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Workspace for code'), {
      target: { value: 'frontend' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(await screen.findByRole('link', { name: 'Open review chat' })).toHaveAttribute(
      'href',
      '/coding?project=frontend'
    );
    expect(createConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        workspace_id: 'w',
        metadata: expect.objectContaining({ coding_workspace: 'frontend' }),
      })
    );
    expect(postMessage).toHaveBeenCalledWith(
      'coding',
      expect.objectContaining({
        message: expect.objectContaining({ metadata: { coding_mode: 'work' } }),
      })
    );
  });
  it('tests an edit before activation, pins it to the reviewed revision and offers undo', async () => {
    const graph = {
      revision: 3,
      profile_id: 'profile',
      nodes: { chat: 'standard', code: true, learning: 'review' },
      history: [],
    };
    getHealth.mockResolvedValue({ ...data, graph });
    const trial = {
      passed: true,
      cases: [{ title: 'Independent task', before: false, after: true }],
      before: 0,
      after: 1,
      checks: [],
    };
    updateHealth
      .mockResolvedValueOnce({ ...data, graph: { ...graph, trial } })
      .mockResolvedValueOnce({
        ...data,
        graph: {
          ...graph,
          revision: 4,
          nodes: { ...graph.nodes, chat: 'focused' },
          history: [{ revision: 4, changed: ['chat'], source: 'apply', at: data.checked_at }],
        },
      });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Voice and chat' }));
    const select = await screen.findByLabelText('Screen context');
    fireEvent.change(select, { target: { value: 'focused' } });
    expect(screen.queryByRole('button', { name: 'Apply revision' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Test change' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply revision' }));
    await waitFor(() =>
      expect(updateHealth).toHaveBeenNthCalledWith(2, {
        workflow_id: 'default',
        graph: { action: 'apply', profile_id: 'profile', revision: 3, nodes: { chat: 'focused' } },
      })
    );
    expect(await screen.findByText('Revision 4')).toBeVisible();
    expect(screen.getByLabelText('Screen context')).toHaveValue('focused');
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(screen.getByRole('button', { name: 'Voice and chat' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByLabelText('Screen context')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revision 4' }));
    expect(screen.getByRole('button', { name: 'Undo last revision' })).toBeVisible();
  });
  it('keeps recorded policy and current policy separate and never allows replay edits', async () => {
    getHealth.mockResolvedValue({
      ...data,
      graph: { profile_id: 'p', revision: 2, nodes: { chat: 'focused' } },
      decisions: [
        {
          id: 'receipt',
          at: data.checked_at,
          route: null,
          events: [],
          count: 0,
          plan: { revision: 1, nodes: { chat: 'standard' }, page: true },
        },
      ],
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Voice and chat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(await screen.findByText(/Recorded revision 1/)).toBeVisible();
    expect(await screen.findByText('Screen attached')).toBeVisible();
    expect(screen.queryByLabelText('Screen context')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Live' }));
    expect(screen.getByRole('button', { name: 'Voice and chat' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByLabelText('Screen context')).toBeNull();
  });
  it('hides admin controls for read-only viewers', async () => {
    getHealth.mockResolvedValue({ ...data, can_edit: false });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Agent health' }));
    expect(
      within(await screen.findByRole('list', { name: 'Observed agents' })).getByText('Coder')
    ).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
