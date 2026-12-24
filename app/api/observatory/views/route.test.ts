import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET, PUT } from './route';
import { initialViews } from '@/modules/observatory/live/preferences';

const owner = vi.hoisted(() => ({ id: 'provider/user' }));
vi.mock('@/app/api/backend-users/utils', () => ({
  getAuthenticatedUser: async () => (owner.id ? { id: owner.id } : null),
  unauthorizedResponse: () => new Response(null, { status: 401 }),
}));
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'agency-views-'));
  vi.stubEnv('AGENCY_OBSERVATORY_DATA_DIR', directory);
  owner.id = 'provider/user';
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});
function send(views?: unknown, id = owner.id, environment = 'published') {
  const write = views !== undefined;
  return (write ? PUT : GET)(
    new Request('http://localhost/api/observatory/views?environment=' + environment, {
      method: write ? 'PUT' : 'GET',
      headers: { 'X-Observatory-User': encodeURIComponent(id), 'Content-Type': 'application/json' },
      body: write ? JSON.stringify(views) : undefined,
    })
  );
}
const saved = {
  lighting: 'night',
  ambient: true,
  bookmarks: [
    { kind: 'agent', id: 'test' },
    { kind: 'room', id: 'lounge', floor: 'map:1' },
    { kind: 'view', name: 'Doorway', floor: 'map:2', pose: { x: 8.5, y: 2.1, zoom: 3.5 } },
  ],
};
it('isolates favourites, views and lighting by session across reloads and sign-outs', async () => {
  expect((await send({ ...saved, userId: 'other' })).status).toBe(200);
  expect(await (await send()).json()).toEqual(saved);
  owner.id = 'other';
  expect((await send(saved, 'provider/user')).status).toBe(409);
  expect(await (await send()).json()).toEqual(initialViews);
  owner.id = '';
  expect((await send()).status).toBe(401);
  expect((await send(saved)).status).toBe(401);
});
it('rejects invalid or duplicate bookmarks without overwriting the previous choices', async () => {
  await send(saved);
  for (const bookmarks of [
    [null],
    [...saved.bookmarks, saved.bookmarks[0]],
    [{ ...saved.bookmarks[2], pose: { x: 1, y: 2, zoom: 10 } }],
  ]) {
    expect((await send({ ...saved, bookmarks })).status).toBe(400);
  }
  expect((await send(saved, owner.id, 'other')).status).toBe(400);
  expect(await (await send()).json()).toEqual(saved);
});
it('accepts only the published office', async () => {
  expect((await send(saved, owner.id, 'custom')).status).toBe(400);
  expect((await send(undefined, owner.id, 'custom')).status).toBe(400);
});
