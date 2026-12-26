import { it, expect } from 'vitest';
import { projectRooms } from './projects';
import { officeActivity, type Work } from './activity';
import type { ObservatoryMap, ObservatoryRoom } from '../engine/world/layoutTypes';
const room = (name: string, workflowId?: string): ObservatoryRoom => ({
  name,
  id: 'room',
  kind: 'workspace',
  bounds: { x: 1, y: 1, width: 10, height: 10 },
  runtime: workflowId ? { workflowId } : undefined,
});
const floor = (id: string, room: ObservatoryRoom): ObservatoryMap => ({
  id,
  name: id,
  rooms: [room],
  size: { width: 12, height: 12 },
  agents: [],
  defaultFloorAssetId: '',
  objects: [
    {
      id: 'table',
      assetId: 'table',
      roomId: 'room',
      position: { x: 4, y: 4 },
      runtime: { role: 'planning-surface' },
    },
  ],
});
const maps = [
  floor('a', room('Meeting room')),
  floor('b', room('Project room')),
  floor('c', room('Workshop', 'bound')),
];
const staff = new Map([['agent', { floorId: 'b' }]]);
function run(id: string, workflowId = id): Work {
  return {
    key: 'run:' + id,
    title: 'Same name',
    runId: id,
    workflowId,
    agentId: 'agent',
    status: 'running',
    approval: false,
  };
}
it('reserves explicit rooms first, groups by workflow ID, avoids double booking and reports overflow', () => {
  const work = [
    run('1', 'docs'),
    run('2', 'docs'),
    run('3', 'extra'),
    run('4', 'bound'),
    run('5', 'last'),
    { ...run('1', 'docs'), key: 'approval:1', approval: true },
  ];
  const result = projectRooms(maps, staff, work);
  expect(result.rooms.map((r) => r.place?.floor)).toEqual(['b', 'a', 'c', undefined]);
  expect(result.rooms[0].runs).toHaveLength(2);
  expect(result.work[5].project).toEqual({ floor: 'b', room: 'room' });
  expect(result.work[0].project).toEqual(result.work[1].project);
  expect(work[0].project).toBeUndefined();
  expect(projectRooms(maps, staff, []).rooms).toHaveLength(0);
});
it('honors run-specific reservations, never commandeers a department office or claims an unlinked review', () => {
  const map = floor('d', room('Team office'));
  map.rooms[0].runtime = { role: 'team-workspace', department: 'Research' };
  const special = floor('e', room('War room'));
  special.rooms[0].runtime = { runId: 'y' };
  const work = [
    run('x'),
    run('y'),
    { ...run('z'), key: 'approval:z', runId: undefined, approval: true },
  ];
  const { rooms } = projectRooms([map, special], staff, work);
  expect(rooms.map((r) => r.place?.floor)).toEqual([undefined, 'e']);
});
it('carries the execution workflow ID through live activity and drops terminal runs', () => {
  const data = officeActivity(
    [],
    [],
    [
      { id: 'r', workflowId: 'wf', status: 'running' },
      { id: 's', workflowId: 'wf', status: 'completed' },
    ],
    [],
    new Map()
  );
  expect(data.work.map((w) => w.workflowId)).toEqual(['wf']);
});
