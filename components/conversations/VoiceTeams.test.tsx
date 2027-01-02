import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@/lib/react-query/queryKeys';
import { VoiceConsole } from './VoiceConsole';

afterEach(cleanup);

it('keeps one ring and opens only an accessible team run without changing home', () => {
  const client = new QueryClient();
  const open = vi.fn();
  const routes = ['/runs', '/workflows'].map((path) => ({ path, name: path, description: '' }));
  client.setQueryData(
    [...queryKeys.backendAgentRuns(), 'voice-active'],
    [
      { id: 'r&2', status: 'running', workflowId: 'daily', currentNodeId: 'n' },
      { id: 'r3', status: 'running', workflowId: 'other', currentNodeId: 'n' },
    ]
  );
  client.setQueryData(queryKeys.backendWorkflowList(), {
    items: [
      {
        id: 'daily',
        name: 'Daily check',
        agent_definitions: [{ id: 'a', name: 'June' }],
        nodes: [{ id: 'n', agent_id: 'a' }],
      },
    ],
  });
  const view = (allowed = routes) => (
    <QueryClientProvider client={client}>
      <VoiceConsole
        routes={allowed}
        ring={<button>Live microphone</button>}
        agent="Main"
        links={[]}
        phase="speaking"
        approvals={0}
        onOpenPage={open}
        transcriptOpen={false}
        onTranscript={vi.fn()}
      >
        Caption
      </VoiceConsole>
    </QueryClientProvider>
  );
  const page = render(view());
  const mic = screen.getByText('Live microphone');
  expect(screen.getByRole('button', { name: 'Solo' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Teams' }));
  expect(screen.getByText('Live microphone')).toBe(mic);
  fireEvent.click(screen.getByRole('link', { name: /June/ }));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ path: '/runs/r%262' }));
  page.rerender(view([routes[0]]));
  expect(screen.queryByRole('button', { name: 'Teams' })).toBeNull();
  expect(screen.queryByText('June')).toBeNull();
  expect(screen.getByText('Live microphone')).toBe(mic);
  client.clear();
});
