import { NextResponse } from 'next/server';
import { backendWorkflowsApi } from '@/lib/api/backend/workflows';
import {
  getAuthenticatedUser,
  getInternalApiKey,
  proxyErrorResponse,
  syncCurrentBackendUser,
  unauthorizedResponse,
} from '@/app/api/backend-users/utils';

async function overview(request?: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorizedResponse();
    await syncCurrentBackendUser(user);
    const patch = request ? await request.json() : undefined;
    const data = await backendWorkflowsApi.agentHealth(user, getInternalApiKey(), patch);
    return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return proxyErrorResponse(error);
  }
}

export function GET() {
  return overview();
}

export function PATCH(request: Request) {
  return overview(request);
}
