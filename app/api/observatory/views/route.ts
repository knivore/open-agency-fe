import { getAuthenticatedUser, unauthorizedResponse } from '@/app/api/backend-users/utils';
import { createObservatoryLayoutStore } from '@/modules/observatory/server/layoutStore';
import { parseViews } from '@/modules/observatory/live/preferences';

async function handle(request: Request, save: boolean) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();
  // Reject stale tabs after an account change. Only the session identifies the owner.
  if (request.headers.get('X-Observatory-User') !== encodeURIComponent(user.id))
    return Response.json({ message: 'Account changed.' }, { status: 409 });
  const environment = new URL(request.url).searchParams.get('environment') ?? 'published';
  if (environment !== 'published')
    return Response.json({ message: 'Unknown environment.' }, { status: 400 });
  const store = createObservatoryLayoutStore();
  const options = { headers: { 'Cache-Control': 'private, no-store' } };
  try {
    if (!save) return Response.json(await store.readViews(user.id, environment), options);
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
      return Response.json({ message: 'Expected JSON.' }, { status: 415 });
    const views = parseViews(await request.json().catch(() => null));
    if (!views) return Response.json({ message: 'Invalid preferences.' }, { status: 400 });
    await store.saveViews(user.id, environment, views);
    return Response.json(views, options);
  } catch {
    return Response.json({ message: 'Views unavailable.' }, { status: 500 });
  }
}
export const GET = (request: Request) => handle(request, false);
export const PUT = (request: Request) => handle(request, true);
