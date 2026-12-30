import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getAuthenticatedUser, syncCurrentBackendUser } from '@/app/api/backend-users/utils';
import { GET, POST } from './route';

vi.mock('@/app/api/backend-users/utils', () => ({
  getAuthenticatedUser: vi.fn(),
  getInternalApiKey: () => 'internal',
  syncCurrentBackendUser: vi.fn(),
  unauthorizedResponse: () => new Response(null, { status: 401 }),
}));
vi.mock('@/lib/api/config', () => ({ getAgencyApiBaseUrl: () => 'http://backend.test' }));

const user = {
  id: 'admin',
  name: 'Admin',
  email: 'admin@example.com',
  image: null,
  authMode: 'dev' as const,
  accessToken: 'agt_session',
};
const context = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const url = 'http://localhost/api/agency/modules';
const upstream = vi.fn<typeof fetch>();
beforeEach(() => {
  upstream.mockReset().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', upstream);
  vi.mocked(getAuthenticatedUser).mockResolvedValue(user);
});
afterEach(() => vi.unstubAllGlobals());

it('refuses anonymous voice requests before synchronization or forwarding', async () => {
  vi.mocked(getAuthenticatedUser).mockResolvedValue(null);
  for (const path of [['voice', 'preview'], ['chat', 'messages', 'audio'], ['chat', 'messages', 'reply', 'speech']]) {
    const route = context('conversations', ...path);
    const request = new Request('http://localhost/api/agency/conversations/' + path.join('/'));
    const response = path.at(-1) === 'speech' ? await GET(request, route) : await POST(request, route);
    expect(response.status).toBe(401);
  }
  expect(upstream).not.toHaveBeenCalled();
  expect(syncCurrentBackendUser).not.toHaveBeenCalled();
});

it('passes the local session alone to the module API and respects backend permission denial', async () => {
  upstream.mockResolvedValueOnce(Response.json({ detail: 'denied' }, { status: 403 }));
  const response = await GET(
    new Request(url, { headers: { Authorization: 'Bearer other' } }),
    context('modules')
  );
  expect(response.status).toBe(403);
  expect(response.headers.get('cache-control')).toContain('no-store');
  const headers = new Headers(upstream.mock.calls[0][1]?.headers);
  expect(headers.get('authorization')).toBe('Bearer agt_session');
  expect(headers.has('x-agency-internal-api-key')).toBe(false);
  expect(syncCurrentBackendUser).not.toHaveBeenCalled();
});

it('rejects anonymous, fallback and external sessions before contacting modules', async () => {
  for (const account of [
    null,
    { ...user, accessToken: 'dev-fallback' },
    { ...user, authMode: 'prod' as const },
  ]) {
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce(account);
    expect((await GET(new Request(url), context('modules'))).status).toBe(account ? 403 : 401);
  }
  expect(upstream).not.toHaveBeenCalled();
});

it('only sends credentials for recognized same-site module actions', async () => {
  const request = (site: string) =>
    new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': site },
      body: '{}',
    });
  expect((await POST(request('cross-site'), context('modules'))).status).toBe(403);
  expect((await POST(request('same-origin'), context('modules', 'local', '../other'))).status).toBe(
    404
  );
  expect(upstream).not.toHaveBeenCalled();
  expect((await POST(request('same-origin'), context('modules', 'local', 'sample'))).status).toBe(
    200
  );
  expect(upstream.mock.calls[0][0].toString()).toBe('http://backend.test/modules/local/sample');
});

it('keeps the regular identity bridge free of module bearer credentials', async () => {
  await GET(new Request('http://localhost/api/agency/runs'), context('runs'));
  const headers = new Headers(upstream.mock.calls[0][1]?.headers);
  expect(headers.has('authorization')).toBe(false);
  expect(headers.get('x-agency-internal-api-key')).toBe('internal');
});

it('forwards the viewer disconnect signal to the execution stream', async () => {
  const request = new Request('http://localhost/api/agency/executions/run/stream');
  await GET(request, context('executions', 'run', 'stream'));
  expect(upstream.mock.calls[0][1]?.signal).toBe(request.signal);
});
