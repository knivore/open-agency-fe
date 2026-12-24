import { currentUserHeaders, localCredentialHeaders } from '@/lib/api/backend/identity';
import { getAgencyApiBaseUrl } from '@/lib/api/config';
import {
  getAuthenticatedUser,
  getInternalApiKey,
  syncCurrentBackendUser,
  unauthorizedResponse,
} from '@/app/api/backend-users/utils';

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

const FORWARDED_REQUEST_HEADERS = ['accept', 'content-type', 'last-event-id', 'range'];
const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

async function proxy(request: Request, context: RouteContext) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return unauthorizedResponse();
  }

  const { path } = await context.params;
  if (!path.length) {
    return Response.json({ message: 'Backend path is required.' }, { status: 400 });
  }

  // Modules require the backend-issued session itself. Never forward a caller's
  // Authorization header or fall back to an identity assertion for these routes.
  const modules = path[0] === 'modules';
  if (modules) {
    const key = /^[a-z][a-z0-9_]{0,22}$/;
    const valid =
      (path.length === 1 && ['GET', 'POST'].includes(request.method)) ||
      (path.length === 2 && request.method === 'POST' && path[1] === 'preview') ||
      (path.length === 2 && ['PATCH', 'DELETE'].includes(request.method) && key.test(path[1])) ||
      (path.length === 3 && request.method === 'POST' && path[1] === 'local' && key.test(path[2]));
    if (!valid) return Response.json({ message: 'Unknown module operation.' }, { status: 404 });
    if (user.authMode !== 'dev' || !user.accessToken?.startsWith('agt_')) {
      return Response.json(
        { message: 'Module Manager requires an Open Agency administrator session.' },
        { status: 403 }
      );
    }
    if (
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      (['PATCH', 'POST'].includes(request.method) &&
        request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    ) {
      return Response.json({ message: 'Invalid module request.' }, { status: 403 });
    }
  } else {
    // The identity bridge creates the user on first use for regular API calls.
    await syncCurrentBackendUser(user);
  }
  const backendBaseUrl = getAgencyApiBaseUrl().replace(/\/+$/, '');
  const upstreamUrl = new URL(`${backendBaseUrl}/${path.join('/')}`);
  upstreamUrl.search = new URL(request.url).search;

  const headers = new Headers(
    modules ? localCredentialHeaders(user) : currentUserHeaders(user, getInternalApiKey())
  );
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) {
      headers.set(name, value);
    }
  }

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
    signal:
      // A dashboard navigation must also release the backend's open event reader.
      (path[0] === 'executions' && path.at(-1) === 'stream') ||
      path.at(-1) === 'speech' || path.join('/') === 'conversations/voice/preview'
        ? request.signal
        : undefined,
  };
  if (!['GET', 'HEAD'].includes(request.method)) {
    init.body = await request.arrayBuffer();
  }

  const upstream = await fetch(upstreamUrl, init);
  const responseHeaders = new Headers();
  upstream.headers.forEach((value, name) => {
    if (!HOP_BY_HOP_RESPONSE_HEADERS.has(name.toLowerCase())) {
      responseHeaders.set(name, value);
    }
  });
  if (modules) responseHeaders.set('cache-control', 'private, no-store');
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
