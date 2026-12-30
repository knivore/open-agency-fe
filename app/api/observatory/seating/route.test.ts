import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET, POST } from './route';
import { stationKey } from '@/modules/observatory/live/stations';
import type { Seating } from '@/modules/observatory/live/organization';
import published from '@/modules/observatory/layouts/publishedLayout.json';

const owner = vi.hoisted(() => ({ id: 'provider/user' }));
vi.mock('@/app/api/backend-users/utils', () => ({
  getAuthenticatedUser: async () => (owner.id ? { id: owner.id } : null),
  unauthorizedResponse: () => new Response(null, { status: 401 }),
}));
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'agency-seating-'));
  vi.stubEnv('AGENCY_OBSERVATORY_DATA_DIR', directory);
  owner.id = 'provider/user';
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});
const body = {
  world: published.world.id,
  publishedAt: published.metadata.publishedAt,
  residents: [
    { id: 'a', department: 'Engineering' },
    { id: 'b', department: 'Engineering' },
  ],
};
function send(input: unknown = body, id = owner.id, environment = 'published') {
  return POST(
    new Request('http://localhost/api/observatory/seating?environment=' + environment, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Observatory-User': encodeURIComponent(id) },
      body: JSON.stringify(input),
    })
  );
}
const get = async (): Promise<Seating> => (await send()).json();

it('restores desks across reads, rejects stale editors, isolates accounts and stores only references', async () => {
  const plan = await get();
  expect(plan.assignments).toHaveLength(2);
  expect(await get()).toEqual(plan);
  const station = plan.stations.find((s) => s.label === 'Small Meeting B')!;
  const change = {
    id: 'a',
    department: 'Research',
    station: stationKey(station),
    revision: plan.revision,
  };
  const writes = await Promise.all([send({ ...body, change }), send({ ...body, change })]);
  expect(writes.map((r) => r.status).sort()).toEqual([200, 409]);
  const saved = await get();
  expect(saved.assignments[0]).toMatchObject({
    pinned: true,
    department: 'Research',
    home: { desk: station.desk },
  });
  expect(saved.assignments[1]).toEqual(plan.assignments[1]);
  expect((await get()).revision).toEqual(saved.revision);
  const folder = path.join(directory, 'seating');
  const file = await readFile(path.join(folder, (await readdir(folder))[0]), 'utf8');
  expect(Object.keys(JSON.parse(file)).sort()).toEqual(['assignments', 'revision']);
  expect(file).not.toContain('position');
  owner.id = 'other';
  expect((await send(body, 'provider/user')).status).toBe(409);
  expect((await get()).assignments).toEqual(plan.assignments);
  owner.id = '';
  expect((await send()).status).toBe(401);
});
it('reserves one executive desk for the current profile without storing its main flag', async () => {
  const residents = [body.residents[0], { ...body.residents[1], main: true }];
  const plan: Seating = await (await send({ ...body, residents })).json();
  expect(plan.assignments[1].home?.desk).toBe('object:level-1-executive-primary-desk');
  expect(plan.assignments[1]).not.toHaveProperty('main');
  const duplicate = residents.map((r) => ({ ...r, main: true }));
  expect((await send({ ...body, residents: duplicate })).status).toBe(400);
});
it('rejects invalid rosters, arbitrary locations, stale layouts and double booking', async () => {
  const plan = await get();
  for (const bad of [
    [...body.residents, ...body.residents],
    [{ id: 'x', department: 'unknown' }],
    [{ id: 'x', department: 'Engineering', instructions: 'private' }],
  ]) {
    expect((await send({ ...body, residents: bad })).status).toBe(400);
  }
  for (const station of ['somewhere', stationKey(plan.assignments[1].home!)]) {
    expect(
      (
        await send({
          ...body,
          change: { id: 'a', station, department: null, revision: plan.revision },
        })
      ).status
    ).toBe(409);
  }
  expect((await send({ ...body, publishedAt: 'old' })).status).toBe(409);
  expect((await send(body, owner.id, 'invalid')).status).toBe(400);
  expect(await get()).toEqual(plan);
});
it('previews only the current account’s published department choices without changing seating', async () => {
  const read = (world = body.world, id = owner.id) =>
    GET(
      new Request('http://localhost/api/observatory/seating?world=' + encodeURIComponent(world), {
        headers: { 'X-Observatory-User': encodeURIComponent(id) },
      })
    );
  expect((await read('')).status).toBe(400);
  expect(await (await read()).json()).toEqual({ overrides: [] });
  expect(await readdir(directory)).toEqual([]);
  const { revision } = await get();
  const updated = await (
    await send({ ...body, change: { id: 'a', department: 'Creative', station: null, revision } })
  ).json();
  const response = await read();
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toEqual({ overrides: [{ id: 'a', department: 'Creative' }] });
  const snapshot = (id = owner.id) =>
    GET(
      new Request(
        'http://localhost/api/observatory/seating?include=homes&world=' +
          encodeURIComponent(body.world),
        { headers: { 'X-Observatory-User': encodeURIComponent(id) } }
      )
    );
  const homes = await snapshot();
  expect(homes.headers.get('cache-control')).toContain('no-store');
  expect(await homes.json()).toEqual({
    assignments: updated.assignments,
    revision: updated.revision,
  });
  expect((await snapshot('other')).status).toBe(409);
  expect(await get()).toEqual(updated);
  expect(await (await read('other')).json()).toEqual({ overrides: [] });
  owner.id = 'second';
  expect((await read(body.world, 'provider/user')).status).toBe(409);
  expect(await (await read()).json()).toEqual({ overrides: [] });
  owner.id = '';
  expect((await read()).status).toBe(401);
});
