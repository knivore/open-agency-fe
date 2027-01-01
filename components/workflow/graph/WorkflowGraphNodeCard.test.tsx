import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { it, expect } from 'vitest';
import { WorkflowGraphNodeCard } from './WorkflowGraphNodeCard';

it('describes the join and downstream task count on a Clean card without changing Detailed', () => {
  const node = {
    id: 'review',
    type: 'workflow.task',
    label: 'Final check',
    data: { dependencyCount: 3, downstreamCount: 1, humanApprovalRequired: true },
  };
  const card = (density: 'detailed' | 'clean') => (
    <ReactFlowProvider>
      <WorkflowGraphNodeCard
        node={node}
        readOnly
        selected={false}
        validationIssues={[]}
        density={density}
      />
    </ReactFlowProvider>
  );
  const view = render(card('clean'));
  expect(screen.getByText('3 prerequisites')).toBeVisible();
  expect(screen.getByText('1 next step')).toBeVisible();
  view.rerender(card('detailed'));
  expect(screen.getByText('3 deps')).toBeVisible();
  expect(screen.getByText('1 next')).toBeVisible();
  expect(screen.queryByText('1 next task')).toBeNull();
  expect(screen.queryByText('3 dependencies')).toBeNull();
});
