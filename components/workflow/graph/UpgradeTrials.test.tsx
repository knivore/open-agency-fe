import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { ModelInventory } from '@/types/workflows';
import { ModelManagement, inventoryLabel } from './ModelManagement';

const policy = {
  enabled: false,
  public: false,
  candidate: 'auto',
  start: 1,
  hours: 4,
  max_gib: 16,
  budget_gib: 0,
};
function show(local = false, live = false) {
  const score = {
    name: 'current:7b',
    digest: 'abc',
    scores: { weather: 2 },
    passes: 14,
    total: 15,
    median_ms: 123,
    load_ms: 1000,
    tokens: 67,
  };
  const submit = vi.fn();
  const inventory = {
    version: 8,
    profile_id: 'p',
    deployment: 'auto',
    nightly: true,
    remote: [],
    local_only: local,
    schedule: '00:15 UTC',
    connections: [],
    assignments: [],
    host: { os: 'Linux', architecture: 'arm64', memory_mib: 12000, accelerators: [] },
    trials: {
      policy,
      baseline: 'current:7b',
      status: 'waiting',
      timezone: 'UTC',
      capacity: 8 * 1024 ** 3,
      candidates: [{ name: 'qwen:4b', source: 'installed', size: 4 * 1024 ** 3 }],
      spent: 0,
      last: live
        ? {
            verdict: 'recommend',
            baseline: score,
            candidate: { ...score, name: 'qwen:4b', scores: { weather: 3 }, passes: 15 },
            repeats: 3,
            at: '2027-01-02T01:05:00Z',
            suite: 'assistant-v1',
            ollama: 'test',
          }
        : null,
    },
  } as unknown as ModelInventory;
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
  return { submit, inventory };
}

it('keeps public discovery and downloads separate from local benchmarks', () => {
  const { submit } = show(true);
  expect(screen.getByLabelText('Search Hugging Face')).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Benchmark overnight'));
  expect(screen.queryByLabelText('Total download allowance')).toBeNull();
  fireEvent.change(screen.getByLabelText('Start hour'), { target: { value: '23' } });
  fireEvent.change(screen.getByLabelText('Candidate'), { target: { value: 'qwen:4b' } });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save discovery settings' }));
  expect(submit).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'configure',
      trials: { ...policy, enabled: true, start: 23, candidate: 'qwen:4b' },
    })
  );
});

it('defaults the cumulative allowance to zero and drops it when permission is removed', () => {
  const { submit } = show();
  fireEvent.click(screen.getByLabelText('Benchmark overnight'));
  fireEvent.click(screen.getByLabelText('Search Hugging Face'));
  const budget = screen.getByLabelText('Total download allowance');
  expect(budget).toHaveValue('0');
  fireEvent.change(budget, { target: { value: '16' } });
  fireEvent.click(screen.getByLabelText('Search Hugging Face'));
  fireEvent.click(screen.getByRole('button', { name: 'Save discovery settings' }));
  expect(submit.mock.calls[0][0].trials).toEqual({ ...policy, enabled: true });
});

it('makes the result visible on the node and keeps Live read-only', () => {
  const { inventory } = show(false, true);
  expect(screen.queryByLabelText('Benchmark overnight')).toBeNull();
  expect(screen.getByText('Upgrade suggested')).toBeVisible();
  expect(screen.getByText('Weather tool')).toBeVisible();
  expect(screen.getByText('15/15')).toBeVisible();
  expect(inventoryLabel(inventory)).toBe('Upgrade suggested');
});
