import { NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  getInternalApiKey,
  syncCurrentBackendUser,
} from '@/app/api/backend-users/utils';
import { currentUserHeaders } from '@/lib/api/backend/identity';
import { getAgencyApiBaseUrl } from '@/lib/api/config';

const headers = { 'Cache-Control': 'private, no-store' };
const failure = (status: number) => NextResponse.json({ status }, { status, headers });

export async function POST(request: Request) {
  // Only accept a same-origin browser submission over TLS or local loopback.
  const origin = URL.parse(request.headers.get('origin') ?? '');
  const host = request.headers.get('host');
  if (
    !origin ||
    origin.host !== host ||
    (origin.protocol !== 'https:' &&
      !(
        origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)
      ))
  )
    return failure(403);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return failure(415);
  try {
    const user = await getAuthenticatedUser();
    if (!user) return failure(401);
    await syncCurrentBackendUser(user);
    const body = await request.text();
    if (body.length > 4096) return failure(413);
    const result = await fetch(getAgencyApiBaseUrl() + '/main-agent/monitor/nvidia', {
      method: 'POST',
      headers: {
        ...currentUserHeaders(user, getInternalApiKey()),
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      redirect: 'error',
      body,
      signal: AbortSignal.timeout(85000),
    });
    // Neither a provider error nor a validation response may echo the submitted secret.
    if (!result.ok) return failure(result.status >= 400 ? result.status : 502);
    const { source } = await result.json();
    if (!['saved', 'missing', 'environment'].includes(source)) return failure(502);
    return NextResponse.json({ source }, { headers });
  } catch {
    return failure(502);
  }
}
