import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import type { ImprovementState } from '@/types/workflows';
import { Connectivity } from './ReviewConnectivity';

afterEach(() => vi.unstubAllGlobals());

function show(source = 'missing', saved = 'hybrid', draft = saved) {
  const client = new QueryClient();
  const refresh = vi.spyOn(client, 'invalidateQueries');
  const edit = vi.fn();
  const state = {
    profile_id: 'main',
    version: 7,
    choices: [],
    policy: { level: 'manual', connectivity: saved, nvidia: false },
    access: {
      nvidia_source: source,
      nvidia_ready: source === 'saved' || source === 'environment',
      remote: [],
    },
  } as unknown as ImprovementState;
  const post = vi.fn();
  vi.stubGlobal('fetch', post);
  vi.stubGlobal('isSecureContext', true);
  render(
    <QueryClientProvider client={client}>
      <Connectivity
        state={state}
        draft={{ ...state.policy, connectivity: draft as 'hybrid' }}
        busy={false}
        edit={edit}
      />
    </QueryClientProvider>
  );
  return { client, refresh, edit, post };
}

it('requires saved remote access before showing a key field', () => {
  show('missing', 'local', 'hybrid');
  expect(screen.getByText(/save policy/i)).toBeVisible();
  expect(screen.queryByLabelText('NVIDIA API key')).toBeNull();
});

it('tests a masked key once without caching it or granting hosted review access', async () => {
  const { post, edit, refresh, client } = show();
  const secret = 'nvapi-private-test-placeholder';
  post.mockResolvedValue(Response.json({ source: 'saved' }));
  const input = screen.getByLabelText('NVIDIA API key');
  expect(input).toHaveAttribute('type', 'password');
  expect(screen.getByRole('link', { name: /get an nvidia key/i })).toHaveAttribute(
    'href',
    expect.stringMatching(/^https:\/\/build\.nvidia\.com\//)
  );
  fireEvent.change(input, { target: { value: secret } });
  fireEvent.click(screen.getByRole('button', { name: 'Test and connect' }));
  expect(input).toHaveValue('');
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][0]).toBe('/api/main-agent/monitor/nvidia');
  expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({
    action: 'connect',
    profile_id: 'main',
    version: 7,
    api_key: secret,
  });
  expect(edit).not.toHaveBeenCalled();
  expect(client.getMutationCache().getAll()).toHaveLength(0);
  expect(document.body.textContent).not.toContain(secret);
});

it('shows a safe retry message when NVIDIA rejects the key', async () => {
  const { post } = show();
  post.mockResolvedValue(new Response('sensitive response', { status: 400 }));
  fireEvent.change(screen.getByLabelText('NVIDIA API key'), {
    target: { value: 'nvapi-private-test-placeholder' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Test and connect' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/key/i);
  expect(document.body.textContent).not.toContain('sensitive response');
  expect(screen.getByLabelText('Allow NVIDIA hosted reviews')).toBeDisabled();
});

it('allows confirmed removal offline without sending another test', async () => {
  const { post } = show('saved', 'local');
  post.mockResolvedValue(Response.json({ source: 'missing' }));
  expect(screen.queryByRole('button', { name: 'Test connection' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Remove key' }));
  expect(await screen.findByRole('status')).toHaveTextContent('The saved key was removed.');
  expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({
    action: 'disconnect',
    profile_id: 'main',
    version: 7,
  });
});

it('cannot replace or delete a server-managed key', () => {
  show('environment');
  expect(screen.getByRole('button', { name: 'Test connection' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  expect(screen.queryByLabelText('NVIDIA API key')).toBeNull();
});
