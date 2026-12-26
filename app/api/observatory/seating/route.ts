import { randomUUID } from 'node:crypto';
import { getAuthenticatedUser, unauthorizedResponse } from '@/app/api/backend-users/utils';
import { createObservatoryLayoutStore } from '@/modules/observatory/server/layoutStore';
import {
  rosterRequest,
  seatingScope,
  seatingRecord,
} from '@/modules/observatory/server/seatingRecord';
import { organize } from '@/modules/observatory/live/organization';
import { workstations } from '@/modules/observatory/live/stations';
import { getObservatoryFullModuleAssetRegistry } from '@/modules/observatory/engine/assets/moduleFullAssetRegistry';

const assets = new Map(getObservatoryFullModuleAssetRegistry().assets.map((a) => [a.id, a]));
const conflict = () =>
  Response.json({ message: 'The office changed. Refresh the seating plan.' }, { status: 409 });

// Serialize read-modify-write operations from the dashboard and Observatory.
// A delayed roster refresh must preserve a desk just pinned in another tab.
const updates = new Map<string, Promise<void>>();
async function exclusive(key: string, run: () => Promise<Response>) {
  const previous = updates.get(key);
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  updates.set(key, next);
  await previous;
  try {
    return await run();
  } finally {
    release();
    if (updates.get(key) === next) updates.delete(key);
  }
}

// Previewing a draft must never allocate desks or update the published
// seating revision. Expansion also needs occupied desk IDs to protect shared homes.
export async function GET(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();
  if (request.headers.get('X-Observatory-User') !== encodeURIComponent(user.id)) return conflict();
  const params = new URL(request.url).searchParams;
  const world = params.get('world')?.trim();
  if (!world || world.length > 512)
    return Response.json({ message: 'Invalid world.' }, { status: 400 });
  try {
    const store = createObservatoryLayoutStore();
    const record = await store.readSeating(user.id, seatingScope('published', world));
    const headers = { 'Cache-Control': 'private, no-store' };
    if (params.get('include') === 'homes') return Response.json(record, { headers });
    const overrides = record.assignments.flatMap((a) =>
      a.override ? [{ id: a.id, department: a.override }] : []
    );
    return Response.json({ overrides }, { headers });
  } catch {
    return Response.json({ message: 'Seating unavailable.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return unauthorizedResponse();
  if (request.headers.get('X-Observatory-User') !== encodeURIComponent(user.id)) return conflict();
  const environment = new URL(request.url).searchParams.get('environment') ?? 'published';
  if (environment !== 'published')
    return Response.json({ message: 'Unknown environment.' }, { status: 400 });
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
    return Response.json({ message: 'Expected JSON.' }, { status: 415 });
  const parsed = rosterRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: 'Invalid roster.' }, { status: 400 });
  const { residents, change, world, publishedAt } = parsed.data;
  const store = createObservatoryLayoutStore();
  const scope = seatingScope(environment, world);
  try {
    return await exclusive(JSON.stringify([user.id, scope]), async () => {
      const layout = (await store.readPublished()).layout;
      if (layout.world.id !== world || layout.metadata?.publishedAt !== publishedAt)
        return conflict();
      const previous = await store.readSeating(user.id, scope);
      if (change && previous.revision !== change.revision) return conflict();
      const stations = workstations(layout, assets);
      let assignments;
      try {
        assignments = organize(
          residents,
          stations,
          previous.assignments,
          change,
          layout.world.preserveHomes === true
        );
      } catch {
        return conflict();
      }
      // Compare records in schema order so repeated reads keep a stable revision.
      const next = seatingRecord.parse({ assignments, revision: previous.revision });
      const changed = JSON.stringify(next.assignments) !== JSON.stringify(previous.assignments);
      const record = changed ? { ...next, revision: randomUUID() } : previous;
      if (changed) await store.saveSeating(user.id, scope, record);
      return Response.json(
        { ...record, stations },
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    });
  } catch {
    return Response.json({ message: 'Seating unavailable.' }, { status: 503 });
  }
}
