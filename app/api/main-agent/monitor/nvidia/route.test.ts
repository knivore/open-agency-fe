import { afterEach, expect, it, vi } from 'vitest';
import { POST } from './route';

vi.mock('@/app/api/backend-users/utils', () => ({
  getAuthenticatedUser: async () => ({ id: 'me', email: 'admin@example.org' }),
  getInternalApiKey: () => null,
  syncCurrentBackendUser: vi.fn(),
}));
vi.mock('@/lib/api/config', () => ({ getAgencyApiBaseUrl: () => 'http://backend:8000' }));
afterEach(() => vi.unstubAllGlobals());

const payload = {
  action: 'connect',
  version: 2,
  profile_id: 'main',
  api_key: 'nvapi-private-test',
};

function request(origin = 'https://agency.example') {
  return new Request('https://agency.example/api/main-agent/monitor/nvidia', {
    method: 'POST',
    headers: { origin, host: 'agency.example', 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

it('rejects cross-origin and insecure remote submissions before forwarding', async () => {
  const api = vi.fn();
  vi.stubGlobal('fetch', api);
  expect((await POST(request('https://elsewhere.example'))).status).toBe(403);
  expect((await POST(request('http://agency.example'))).status).toBe(403);
  expect(api).not.toHaveBeenCalled();
});

it('only returns a known connection status and strips upstream errors', async () => {
  const api = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...payload, source: 'saved' }))
    .mockResolvedValueOnce(Response.json(payload, { status: 400 }));
  vi.stubGlobal('fetch', api);
  const response = await POST(request());
  expect(await response.json()).toEqual({ source: 'saved' });
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(api).toHaveBeenCalledWith(
    'http://backend:8000/main-agent/monitor/nvidia',
    expect.objectContaining({ redirect: 'error', cache: 'no-store' })
  );
  const error = await POST(request());
  expect(error.status).toBe(400);
  expect(await error.text()).not.toContain('private-test');
});
