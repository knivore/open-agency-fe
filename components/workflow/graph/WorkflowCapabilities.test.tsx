import { render, screen, within } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it, vi } from 'vitest';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';
import WorkflowGraphInspector from '../WorkflowGraphInspector';
import { WorkflowGraphNodeCard } from './WorkflowGraphNodeCard';
import { WorkflowCapabilityProvider } from './WorkflowCapabilities';

const catalog = {
  items: ['read', 'future', 'write', 'other'].map((id) => ({
    id,
    name: id,
    display_name: id + ' record',
    description: '',
    security: { requires_approval: id === 'write' },
  })),
  workflow_capabilities: [
    { id: 'read', group: 'registry_pair', skills: ['guide'], code_mode: true },
    { id: 'future', group: 'registry_pair', skills: ['guide'], code_mode: false },
    { id: 'write', group: null, skills: ['changes'], code_mode: false },
    { id: 'other', group: null, skills: ['private'], code_mode: true },
    { id: 'missing', group: null, skills: ['stale'], code_mode: true },
  ],
};

function graph(
  type: string,
  toolIds: string[],
  assigned = ['read', 'read', 'future', 'missing'],
  legacy = false
) {
  const node = { id: 'n', label: 'Review', type, data: { agentId: 'a', toolIds } };
  return (
    <ReactFlowProvider>
      <WorkflowCapabilityProvider
        catalog={legacy ? { items: catalog.items } : catalog}
        workflow={{
          agent_definitions: [
            { id: 'a', name: 'Review', tool_ids: assigned },
            { id: 'b', name: 'Elsewhere', toolIds: ['other'] },
          ],
          task_definitions: [
            { id: 't', name: 'Publish', description: '', agent_id: 'a', tool_ids: ['write'] },
          ],
        }}
      >
        <WorkflowGraphNodeCard
          node={node}
          readOnly
          selected
          validationIssues={[]}
          density="clean"
        />
        <WorkflowGraphInspector
          node={node}
          readOnly
          document={{ schemaVersion: 'graph.document.v1', id: 'w', nodes: [node], edges: [] }}
          onClose={vi.fn()}
          onUpdateDocument={vi.fn()}
          onUpdateNode={vi.fn()}
          onUpdateEdge={vi.fn()}
        />
      </WorkflowCapabilityProvider>
    </ReactFlowProvider>
  );
}

describe('Workflow capabilities', () => {
  it('shows registry groups, related guidance and separate task overrides without changing permissions', () => {
    render(graph(workflowGraphNodeTypes.agent, []));
    expect(screen.getByText(/2 skills .*Code Mode via Main Agent/)).toBeInTheDocument();
    const details = within(screen.getByRole('region', { name: 'Agent capabilities' }));
    expect(details.getByText('registry_pair')).toBeInTheDocument();
    expect(details.getByText('future record')).toBeInTheDocument();
    expect(details.getByText('1 tool for 2 operations')).toBeInTheDocument();
    expect(details.getByText(/Task override.*Publish/)).toBeInTheDocument();
    expect(details.getByText('Approval required')).toBeInTheDocument();
    expect(details.getByText('guide')).toBeInTheDocument();
    expect(details.queryByText(/private|other record|stale/)).toBeNull();
    expect(details.queryByRole('button')).toBeNull();
  });

  it('intersects a tool node with live grants and removes stale groups and Code Mode', () => {
    const { rerender } = render(graph(workflowGraphNodeTypes.tool, ['future', 'other']));
    const section = screen.getByRole('region', { name: 'Agent capabilities' });
    expect(section).toHaveTextContent('future record');
    expect(section).not.toHaveTextContent(
      /read record|registry_pair|Code Mode|private|write record/
    );
    rerender(graph(workflowGraphNodeTypes.tool, ['future', 'other'], []));
    expect(screen.queryByRole('region', { name: 'Agent capabilities' })).toBeNull();
    rerender(graph(workflowGraphNodeTypes.agent, [], ['read'], true));
    expect(screen.queryByRole('region', { name: 'Agent capabilities' })).toBeNull();
  });
});
