import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import type { Work } from './activity';
import { Attention } from './Attention';

afterEach(cleanup);
const base: Work = {
  key: 'run:r',
  title: 'Publish',
  agentId: 'a',
  runId: 'r',
  status: 'waiting for approval',
  approval: false,
  reviewId: 'q/r',
};
const request = { ...base, key: 'approval:q/r', approval: true, title: 'Check release' };
const failed = {
  ...base,
  reviewId: undefined,
  title: 'Sync',
  status: 'failed',
  runId: 'bad/id',
  key: 'run:bad/id',
};
const wait = {
  ...base,
  reviewId: undefined,
  title: 'Report',
  status: 'waiting for input',
  runId: 'ask',
  key: 'run:ask',
};
it('prioritizes unique pending decisions, blocked work and recent failures and only links to review surfaces', () => {
  const inspect = vi.fn();
  const { container, rerender } = render(
    <Attention
      work={[base, wait, request]}
      recent={[failed]}
      inspect={inspect}
      name={() => 'Ada'}
    />
  );
  expect(screen.getByText('Needs attention (3)')).toBeVisible();
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
    '/operations/main-agent-monitor?approval=q%2Fr#approval-inbox',
    '/runs/ask',
    '/runs/bad%2Fid',
  ]);
  expect(container.textContent).not.toContain('Publish');
  fireEvent.click(screen.getByRole('button', { name: /Report/ }));
  expect(inspect).toHaveBeenCalledWith(wait.key, 'a');
  rerender(
    <Attention work={[wait]} recent={[failed]} inspect={inspect} name={() => 'Ada'} delayed />
  );
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  rerender(
    <Attention
      work={[{ ...wait, status: 'running' }]}
      recent={[]}
      inspect={inspect}
      name={() => 'Ada'}
    />
  );
  expect(container).toBeEmptyDOMElement();
});
it('shows distinct requests on one run and no raw failure data', () => {
  const extra = { ...request, reviewId: 'more', key: 'approval:more' };
  const { container } = render(
    <Attention
      work={[base, request, extra]}
      recent={[{ ...failed, ...{ error: 'private output' } }]}
      inspect={vi.fn()}
      name={() => ''}
    />
  );
  expect(screen.getAllByRole('link')).toHaveLength(3);
  expect(container.textContent).not.toContain('private');
});
