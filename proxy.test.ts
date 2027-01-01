import { afterEach, describe, expect, it, vi } from 'vitest';
import proxy, { config } from './proxy';
import { NextRequest } from 'next/server';

const origin = 'http://localhost:3000';

function session(authenticated: boolean) {
  const user = authenticated ? { id: 'dev-user' } : null;
  vi.stubGlobal('fetch', async () => Response.json({ user }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it('leaves setup and self-authenticating conversations outside the proxy while protecting siblings and backend rewrites', () => {
  const matches = new RegExp('^' + config.matcher[0]);
  for (const path of [
    '/setup',
    '/setup/first',
    '/api/agency/conversations',
    '/api/agency/conversations/id/messages/audio',
  ]) {
    expect(matches.test(path), path).toBe(false);
  }
  for (const path of [
    '/setup-more',
    '/api/agency/conversations-more',
    '/backend/conversations',
    '/backend/workflows',
  ]) {
    expect(matches.test(path), path).toBe(true);
  }
});

describe('proxy auth redirects', () => {
  it('allows a signed-out visitor to reach first-run setup routes', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const path of [
      '/setup',
      '/backend/setup/status',
      '/backend/auth/bootstrap',
      '/docs',
      '/docs/installation',
    ]) {
      const response = await proxy(new NextRequest(origin + path));
      expect(response.status, path).toBe(200);
      expect(response.headers.get('location'), path).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['/backend/docs', '/api/docs'])('keeps %s protected', async (path) => {
    session(false);
    expect((await proxy(new NextRequest(origin + path))).status).toBe(401);
  });

  it.each([
    {
      path: '/docs-private',
      authenticated: false,
      destination: '/login?callbackUrl=%2Fdocs-private&status=unauthorized',
    },
    {
      path: '/memory-graph?view=connected&mode=3d',
      authenticated: false,
      destination:
        '/login?callbackUrl=%2Fmemory-graph%3Fview%3Dconnected%26mode%3D3d&status=unauthorized',
    },
    {
      path: '/login?callbackUrl=%2Fmemory-graph%3Fview%3Dconnected',
      authenticated: true,
      destination: '/memory-graph?view=connected',
    },
    {
      path: '/login?callbackUrl=%2F%5Cattacker.example',
      authenticated: true,
      destination: '/assistant',
    },
    {
      path: '/login?callbackUrl=%2Fsetup&status=unauthorized',
      authenticated: false,
      destination: '/setup',
    },
  ])(
    'redirects $path to $destination on the same origin',
    async ({ path, authenticated, destination }) => {
      session(authenticated);
      const response = await proxy(new NextRequest(origin + path));
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(origin + destination);
    }
  );

  it.each([
    ['', '/workspace'],
    ['?callbackUrl=%2Fassistant', '/assistant'],
  ])('uses the remembered home only without a login destination %s', async (query, expected) => {
    session(true);
    const request = new NextRequest(origin + '/login' + query, {
      headers: { cookie: 'agency.home=workspace' },
    });
    expect((await proxy(request)).headers.get('location')).toBe(origin + expected);
  });
});

it.each([
  { authenticated: false, status: 401 },
  { authenticated: true, status: 200 },
])(
  'returns HTTP $status without an HTML redirect for backend mutations',
  async ({ authenticated, status }) => {
    session(authenticated);
    const request = new NextRequest(origin + '/backend/conversations', {
      method: 'POST',
    });
    const response = await proxy(request);
    expect(response.status).toBe(status);
    expect(response.headers.get('location')).toBeNull();
  }
);
