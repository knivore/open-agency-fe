import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { ModelInventory } from '@/types/workflows';
import { ModelManagement } from './ModelManagement';
import { ModelAdvice } from '@/components/agent-app/ModelAdvice';

const health = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/backend/workflows', () => ({ mainAgentMonitorApi: { getHealth: health } }));

const policy = { mode: 'supervised', scope: 'main', focus: 'auto', profiles: [] };
const option = {
  id: 'small',
  name: 'Local Small',
  model: 'local:small',
  type: 'assistant',
  kind: 'local',
  tools: true,
  grant: null,
};
const inventory = {
  version: 3,
  profile_id: 'p',
  deployment: 'auto',
  nightly: true,
  remote: [],
  local_only: false,
  schedule: '00:15 UTC',
  connections: [],
  assignments: [],
  host: { os: 'macOS', memory_mib: 32000, accelerators: [] },
  coverage: {
    policy,
    options: [
      option,
      { ...option, id: 'a', name: 'Remote A', grant: 'a', kind: 'api' },
      { ...option, id: 'b', name: 'Remote B', grant: 'b', kind: 'api' },
    ],
    targets: [
      {
        key: 'k',
        agent: 'Sage',
        agent_id: 'a',
        workflow_id: 'w',
        workflow: 'News',
        label: 'Check',
        node_id: 'n',
        suite: 'review',
        model: 'local:base',
        status: 'ready',
        source: 'task',
        shared_workflows: 2,
        issues: 0,
      },
    ],
    workflows: [{ workflow_id: 'w', name: 'News', count: 1, profiles: 1 }],
  },
} as unknown as ModelInventory;
function setup(live = false) {
  const submit = vi.fn();
  render(
    <ModelManagement
      inventory={inventory}
      editable={!live}
      monitored
      busy={false}
      error={false}
      submit={submit}
    />
  );
  return submit;
}

it('saves supervised workflow focus without any profile grants or model mutation', () => {
  const submit = setup();
  fireEvent.change(screen.getByLabelText('Review scope'), { target: { value: 'workflows' } });
  fireEvent.change(screen.getByLabelText('Prioritize assignment'), { target: { value: 'k' } });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save discovery settings' }));
  expect(submit).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'configure',
      coverage: { ...policy, scope: 'workflows', focus: 'k' },
    })
  );
});
it('keeps hosted checks opt-in and clears consent in advisory mode', () => {
  const submit = setup();
  fireEvent.click(screen.getByLabelText('Remote A'));
  expect(screen.getByRole('button', { name: 'Save discovery settings' })).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Remote B'));
  fireEvent.change(screen.getByLabelText('Model review mode'), { target: { value: 'advisory' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save discovery settings' }));
  expect(submit.mock.calls[0][0].coverage.profiles).toEqual([]);
});
it('allows inspection of assignment details in Live without editing', () => {
  setup(true);
  expect(screen.queryByLabelText('Review scope')).toBeNull();
  expect(screen.getByText('Agency model coverage')).toBeVisible();
  expect(screen.getByText(/News · Check/)).toBeInTheDocument();
});
it('suggests a permitted profile at creation and stages only after a click', async () => {
  const onSelect = vi.fn();
  health.mockResolvedValue({ model_management: inventory });
  render(<ModelAdvice role="Researcher" current="" profiles={[option]} onSelect={onSelect} />);
  fireEvent.click(screen.getByRole('button', { name: 'Get model advice' }));
  const use = await screen.findByRole('button', { name: 'Use in draft' });
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.click(use);
  expect(onSelect).toHaveBeenCalledWith('small');
});

it('preserves the original inheritance choice when undoing a proposed override', async () => {
  const onSelect = vi.fn();
  health.mockResolvedValue({
    model_management: {
      ...inventory,
      coverage: {
        ...inventory.coverage,
        targets: [
          {
            ...inventory.coverage!.targets[0],
            included: true,
            profile_id: 'original',
            task_id: 'task',
            candidate_profile: 'small',
            last: {
              verdict: 'recommend',
              candidate: { name: 'small', passes: 15, total: 15, median_ms: 100 },
              baseline: { median_ms: 130 },
            },
          },
        ],
      },
    },
  });
  render(
    <ModelAdvice
      role="Review"
      current="original"
      inherited
      agentId="a"
      taskId="task"
      workflowId="w"
      profiles={[option]}
      onSelect={onSelect}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'Get model advice' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Use in draft' }));
  fireEvent.click(screen.getByRole('button', { name: 'Undo suggestion' }));
  expect(onSelect.mock.calls).toEqual([['small'], ['']]);
});
