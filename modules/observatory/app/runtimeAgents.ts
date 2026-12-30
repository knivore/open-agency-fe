import { advance, assignedAgent, type Progress } from '../live/activity';
import { getOfficeAssets } from '@/modules/observatory/engine/assets/moduleFullAssetRegistry';
import { assemblyPlacementIssue } from '../engine/world/placementRules';
import { createOfficePreset } from '../engine/world/officeAssemblies';
import type { RunSessionSummary } from '@/types/runtime';
import { cloneObservatoryLayout } from '@/modules/observatory/engine/world/layoutEditing';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';
import {
  type ObservatoryRuntimePreviewMode,
  type ObservatoryRuntimeAgentSource,
  type ObservatoryRuntimeRunContext,
  type ObservatoryRuntimeEventContext,
} from './ObservatoryRuntimeSurface';
import {
  reviewedFurnitureAssetIds,
  getVisualizableRuns,
  getVisualizableRuntimeContexts,
  isTerminalRunStatus,
  compareRuntimeRunPriority,
} from './runtimeFloors';
import {
  type ObservatoryFurnitureBehaviorRole,
  isWorkingBehavior,
  pickObjectAdjacentWalkablePoint,
  pickRoomRoamPoint,
  isLayoutGridWalkable,
  classifyObjectBehaviorRole,
} from './runtimeBehavior';

const runtimeAgentAssetIds = [
  'human:atlas',
  'human:byte',
  'human:clio',
  'human:delta',
  'human:echo',
];

export function createLayoutAgentSources(
  layout: ObservatoryLayoutDocument
): ObservatoryRuntimeAgentSource[] {
  return (layout.world.maps[0]?.agents ?? []).map((agent) => ({
    description: agent.runtime?.description ?? null,
    id: agent.id,
    name: agent.name,
    role: agent.runtime?.behavior ?? null,
  }));
}

export function applyIdleAgentsToLayout(
  layout: ObservatoryLayoutDocument,
  agents: ObservatoryRuntimeAgentSource[],
  useLayoutAgentsWhenEmpty: boolean
): ObservatoryLayoutDocument {
  const nextLayout = cloneObservatoryLayout(layout);
  const map = nextLayout.world.maps[0];

  if (!map) {
    return nextLayout;
  }

  const seedAgents = map.agents;
  const idleAgentSources =
    agents.length > 0
      ? agents
      : useLayoutAgentsWhenEmpty
        ? createLayoutAgentSources(nextLayout)
        : [];

  map.agents = idleAgentSources.map((agent, index) => {
    const seedAgent = seedAgents[index % Math.max(seedAgents.length, 1)];
    const room = seedAgent?.roomId
      ? map.rooms.find((candidate) => candidate.id === seedAgent.roomId)
      : map.rooms[index % Math.max(map.rooms.length, 1)];
    const seedPosition = seedAgent?.position ?? deriveRuntimeAgentPosition(room, index);
    const position = isLayoutGridWalkable(map, seedPosition)
      ? seedPosition
      : room
        ? pickRoomRoamPoint(map, room, agent.id, index)
        : seedPosition;

    return {
      assetId: seedAgent?.assetId ?? runtimeAgentAssetIds[index % runtimeAgentAssetIds.length],
      id: agent.id,
      name: agent.name?.trim() || seedAgent?.name || agent.id,
      position,
      roomId: room?.id,
      runtime: {
        assignedWorkflows: agent.assignedWorkflows,
        behavior: 'ambient',
        description: describeIdleAgentPresence(agent),
        role: agent.role ?? null,
      },
      status: 'idle',
    };
  });

  return nextLayout;
}

function describeIdleAgentPresence(agent: ObservatoryRuntimeAgentSource) {
  const workflowNames =
    agent.assignedWorkflows
      ?.map((workflow) => workflow.name || workflow.id)
      .filter(Boolean)
      .slice(0, 4) ?? [];
  const assignmentSummary =
    workflowNames.length > 0
      ? ` Assigned workflows: ${workflowNames.join(', ')}${
          (agent.assignedWorkflows?.length ?? 0) > workflowNames.length ? ', ...' : ''
        }.`
      : '';
  const roleSummary = agent.role ? ` Role: ${agent.role}.` : '';
  const descriptionSummary = agent.description ? ` ${agent.description}` : '';

  return `Idle ambient presence. The agent can roam, pause, sit, or visit common areas until a workflow starts.${roleSummary}${assignmentSummary}${descriptionSummary}`;
}

export function applyRuntimeAgentsToLayout(
  layout: ObservatoryLayoutDocument,
  agents: ObservatoryRuntimeAgentSource[],
  runs: RunSessionSummary[],
  runtimeContext: ObservatoryRuntimeRunContext[],
  previewMode: ObservatoryRuntimePreviewMode,
  runtimeObjectOverlays: boolean
): ObservatoryLayoutDocument {
  const nextLayout = cloneObservatoryLayout(layout);
  const map = nextLayout.world.maps[0];

  if (!map) {
    return nextLayout;
  }

  const seedAgents = map.agents;
  const runtimeContexts: ObservatoryRuntimeRunContext[] =
    runtimeContext.length > 0
      ? getVisualizableRuntimeContexts(runtimeContext, previewMode)
      : getVisualizableRuns(runs, previewMode).map((run) => ({
          events: [],
          logs: [],
          run,
          workflow: null,
        }));
  const runtimeRuns = runtimeContexts.map((context) => context.run);
  const agentsForLayout = createRuntimeDisplayAgents(agents, runtimeContexts);
  const workflowRooms = assignWorkflowRooms(map, runtimeRuns);
  // Contexts are sorted by priority. Never infer an assignment from the position of a
  // sprite in the catalog. This uses the same identity rules as the live dashboard.
  const byAgent = new Map<string, ObservatoryRuntimeRunContext>();
  for (const context of runtimeContexts) {
    let progress: Progress | undefined;
    for (const event of context.events) {
      progress = advance(context.run.id, progress, {
        id: String(event.sequence),
        execution_id: context.run.id,
        event_type: event.eventType,
        timestamp: event.timestamp ?? undefined,
        sequence: event.sequence,
        agent_id: event.agentId,
        task_id: event.taskId,
      });
    }
    const agentId = assignedAgent(context.run, context.workflow, progress);
    if (agentId && !byAgent.has(agentId)) byAgent.set(agentId, context);
  }
  const agentCountsByWorkflowId = new Map<string, number>();
  for (const { run } of byAgent.values()) {
    const id = run.workflowId ?? `workflow:${run.id}`;
    agentCountsByWorkflowId.set(id, (agentCountsByWorkflowId.get(id) ?? 0) + 1);
  }
  const assignedAgentCounts = new Map<string, number>();
  const occupiedDeskIds = new Set<string>();
  const assetsById = getOfficeAssets();

  // Reuse furnished floors. Deciding before adding the first temporary desk
  // keeps later workflows on an empty overflow floor eligible for their own.
  const needsFurniture = !map.objects.some((object) => object.runtime?.role === 'workstation');
  for (const [workflowId, room] of workflowRooms) {
    const context = runtimeContexts.find(
      (candidate) => (candidate.run.workflowId ?? `workflow:${candidate.run.id}`) === workflowId
    );
    attachWorkflowRoomRuntime(room, workflowId, context);
    if (runtimeObjectOverlays && needsFurniture) {
      const requiredWorkstations = Math.max(1, agentCountsByWorkflowId.get(workflowId) ?? 1);
      ensureWorkflowRoomObjects(map, room, workflowId, requiredWorkstations, context);
    }
  }

  map.agents = agentsForLayout.map((agent, index) => {
    const runtimeContextForAgent = byAgent.get(agent.id);
    const runtimeRun = runtimeContextForAgent?.run;

    if (runtimeContextForAgent && runtimeRun) {
      const workflowId = runtimeRun.workflowId ?? `workflow:${runtimeRun.id}`;
      const workflowRoom =
        workflowRooms.get(workflowId) ?? map.rooms[index % Math.max(map.rooms.length, 1)];
      const workflowAgentIndex = assignedAgentCounts.get(workflowId) ?? 0;
      assignedAgentCounts.set(workflowId, workflowAgentIndex + 1);
      const behavior = mapRunToAgentBehavior(runtimeRun);
      const targetObject = findWorkflowTargetObject(
        map,
        workflowId,
        behavior,
        workflowAgentIndex,
        occupiedDeskIds
      );
      if (targetObject?.runtime?.role === 'workstation') occupiedDeskIds.add(targetObject.id);
      const fallbackPoint = deriveRuntimeAgentPosition(workflowRoom, workflowAgentIndex);
      const targetPoint = targetObject
        ? (pickObjectAdjacentWalkablePoint(
            map,
            targetObject,
            agent.id,
            fallbackPoint,
            assetsById,
            workflowAgentIndex
          ) ?? fallbackPoint)
        : fallbackPoint;
      const stagingPoint = workflowRoom
        ? pickWorkflowStagingPoint(map, workflowRoom, agent.id, workflowAgentIndex)
        : targetPoint;
      const dynamicLaptopObject =
        runtimeObjectOverlays &&
        !targetObject &&
        isWorkingBehavior(behavior) &&
        !isTerminalRunStatus(runtimeRun.status)
          ? ensureAgentLaptopObject(
              map,
              agent.id,
              workflowId,
              runtimeRun,
              targetObject,
              targetPoint
            )
          : null;

      return {
        assetId: runtimeAgentAssetIds[index % runtimeAgentAssetIds.length],
        id: agent.id,
        name: agent.name?.trim() || agent.id,
        position: stagingPoint,
        roomId: workflowRoom?.id,
        runtime: {
          assignedWorkflows: agent.assignedWorkflows,
          behavior,
          description: describeRunAssignment(runtimeRun, behavior),
          logs: createAgentLogPreview(agent.id, runtimeContextForAgent),
          recentEvents: createAgentEventPreview(agent.id, runtimeContextForAgent),
          role: agent.role ?? null,
          runId: runtimeRun.id,
          targetObjectId: targetObject?.id ?? dynamicLaptopObject?.id,
          workflowId,
        },
        status: mapRunToAgentStatus(runtimeRun),
      };
    }

    const seedAgent = seedAgents[index % Math.max(seedAgents.length, 1)];
    const room = seedAgent?.roomId
      ? map.rooms.find((candidate) => candidate.id === seedAgent.roomId)
      : map.rooms[index % Math.max(map.rooms.length, 1)];
    const preferredPosition = seedAgent?.position ?? deriveRuntimeAgentPosition(room, index);
    const position = normalizeAgentPositionToRoomNetwork(
      map,
      preferredPosition,
      room,
      agent.id,
      index
    );

    return {
      assetId: runtimeAgentAssetIds[index % runtimeAgentAssetIds.length],
      id: agent.id,
      name: agent.name?.trim() || agent.id,
      position,
      roomId: room?.id,
      runtime: {
        assignedWorkflows: agent.assignedWorkflows,
        behavior: 'ambient',
        description: describeIdleAgentPresence(agent),
        role: agent.role ?? null,
      },
      status: 'idle',
    };
  });
  // Reserve seats for idle agents only after every active run has claimed its desk.
  const freeDesks = map.objects.filter(
    (object) => object.runtime?.role === 'workstation' && !occupiedDeskIds.has(object.id)
  );
  for (const agent of map.agents) {
    if (agent.runtime?.behavior === 'ambient') agent.runtime.targetObjectId = freeDesks.shift()?.id;
  }

  return nextLayout;
}

function normalizeAgentPositionToRoomNetwork(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  preferredPoint: { x: number; y: number },
  preferredRoom: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number] | undefined,
  agentId: string,
  seed: number
) {
  if (isLayoutGridWalkable(map, preferredPoint)) {
    return preferredPoint;
  }

  if (preferredRoom) {
    const roomPoint = pickRoomRoamPoint(map, preferredRoom, agentId, seed);
    if (isLayoutGridWalkable(map, roomPoint)) {
      return roomPoint;
    }
  }

  for (const room of map.rooms) {
    const roomPoint = pickRoomRoamPoint(map, room, agentId, seed);
    if (isLayoutGridWalkable(map, roomPoint)) {
      return roomPoint;
    }
  }

  return preferredPoint;
}

function createRuntimeDisplayAgents(
  agents: ObservatoryRuntimeAgentSource[],
  runtimeContexts: ObservatoryRuntimeRunContext[]
) {
  const workflowAgents = new Map<string, ObservatoryRuntimeAgentSource>();

  runtimeContexts.forEach((context) => {
    context.workflow?.agent_definitions?.forEach((agent) => {
      workflowAgents.set(agent.id, {
        assignedWorkflows: context.workflow
          ? [{ id: context.workflow.id, name: context.workflow.name }]
          : undefined,
        description: agent.description ?? null,
        id: agent.id,
        name: agent.name || agent.id,
        role: agent.role ?? null,
      });
    });
  });

  if (workflowAgents.size > 0) {
    return Array.from(workflowAgents.values());
  }

  return agents;
}

function ensureAgentLaptopObject(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  agentId: string,
  workflowId: string,
  run: RunSessionSummary,
  targetObject: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number] | undefined,
  targetPoint: { x: number; y: number }
) {
  const laptopId = `object:agent-laptop-${sanitizeRuntimeId(run.id)}-${sanitizeRuntimeId(agentId)}`;
  const existing = map.objects.find((object) => object.id === laptopId);

  if (existing) {
    return existing;
  }

  const position = targetObject
    ? { ...targetObject.position }
    : { x: targetPoint.x, y: Math.max(0, targetPoint.y - 1) };

  const laptopObject: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number] = {
    assetId: reviewedFurnitureAssetIds.agentLaptop,
    blocksMovement: false,
    id: laptopId,
    position,
    roomId: targetObject?.roomId,
    runtime: {
      behavior: 'executing',
      description: `Dynamic laptop for ${agentId} while executing run ${run.id}.`,
      runId: run.id,
      workflowId,
    },
    size: { width: 2, height: 3 },
  };

  map.objects.push(laptopObject);
  return laptopObject;
}

function assignWorkflowRooms(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  runs: RunSessionSummary[]
) {
  const assignments = new Map<
    string,
    ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number]
  >();
  const availableRooms = [...map.rooms].sort(compareWorkflowRoomPriority);
  const sortedRuns = [...runs].sort(compareRuntimeRunPriority);

  sortedRuns.forEach((run, index) => {
    const workflowId = run.workflowId ?? `workflow:${run.id}`;
    if (assignments.has(workflowId)) {
      return;
    }

    const room = pickWorkflowRoomForRun(run, availableRooms, new Set(assignments.values()), index);
    if (room) {
      room.runtime = {
        behavior: mapRunToAgentBehavior(run),
        description: `Workflow ${workflowId} team room. Select the room to inspect assigned agents.`,
        runId: run.id,
        workflowId,
      };
      assignments.set(workflowId, room);
    }
  });

  return assignments;
}

function compareWorkflowRoomPriority(
  left: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number],
  right: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number]
) {
  return (
    workflowRoomKindPriority(left.kind) - workflowRoomKindPriority(right.kind) ||
    left.id.localeCompare(right.id)
  );
}

function workflowRoomKindPriority(
  kind: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number]['kind']
) {
  if (kind === 'runtime') {
    return 0;
  }

  if (kind === 'workspace') {
    return 1;
  }

  return 2;
}

function pickWorkflowRoomForRun(
  run: RunSessionSummary,
  rooms: ObservatoryLayoutDocument['world']['maps'][number]['rooms'],
  assignedRooms: Set<ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number]>,
  index: number
) {
  const behavior = mapRunToAgentBehavior(run);
  const preferredKinds = isWorkingBehavior(behavior)
    ? ['runtime', 'workspace']
    : behavior === 'planning' || behavior === 'approval'
      ? ['workspace', 'runtime']
      : ['commons', 'workspace', 'runtime'];
  const preferredRoom = preferredKinds.flatMap((kind) =>
    rooms.filter((room) => room.kind === kind && !assignedRooms.has(room))
  )[0];

  if (preferredRoom) {
    return preferredRoom;
  }

  return rooms[index % Math.max(rooms.length, 1)];
}

function attachWorkflowRoomRuntime(
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number],
  workflowId: string,
  runtimeContext: ObservatoryRuntimeRunContext | undefined
) {
  room.runtime = {
    behavior: 'executing',
    description: `Workflow ${workflowId} team room. Select the room to inspect assigned agents and workflow logs.`,
    logs: createWorkflowLogPreview(runtimeContext),
    recentEvents: createWorkflowEventPreview(runtimeContext),
    runId: runtimeContext?.run.id,
    workflowId,
  };
}

function ensureWorkflowRoomObjects(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number],
  workflowId: string,
  workstationCount: number,
  runtimeContext: ObservatoryRuntimeRunContext | undefined
) {
  const objectPrefix = sanitizeRuntimeId(workflowId);
  const whiteboardId = `object:workflow-whiteboard-${objectPrefix}`;
  const whiteboardPosition = clampPointToRoom(
    room,
    { x: room.bounds.x + 2, y: room.bounds.y + 2 },
    { width: 2, height: 3 }
  );

  if (!map.objects.some((object) => object.id === whiteboardId)) {
    map.objects.push({
      assetId: reviewedFurnitureAssetIds.planningWhiteboard,
      blocksMovement: true,
      id: whiteboardId,
      position: whiteboardPosition,
      roomId: room.id,
      runtime: {
        behavior: 'planning',
        description: `Planning board for workflow ${workflowId}.`,
        logs: createWorkflowLogPreview(runtimeContext),
        recentEvents: createWorkflowEventPreview(runtimeContext),
        runId: runtimeContext?.run.id,
        workflowId,
      },
      size: { width: 2, height: 3 },
    });
  }

  for (let index = 0; index < workstationCount; index += 1) {
    const workstationId = `object:workflow-workstation-${objectPrefix}-${index + 1}`;
    const workstationPosition = clampPointToRoom(
      room,
      {
        x: room.bounds.x + 3 + (index % 3) * 3,
        y: room.bounds.y + 5 + Math.floor(index / 3) * 3,
      },
      { width: 2, height: 3 }
    );

    if (map.objects.some((object) => object.id === workstationId)) {
      continue;
    }

    // In an overflow room, reserve the same three rows as the builder preset.
    // The first row holds the chair, followed by the desk and its apron.
    const parts = createOfficePreset('laptop', 'white', {
      x: workstationPosition.x,
      y: workstationPosition.y + 1,
    }).map((part, partIndex) => {
      const seat = part.runtime?.role === 'workstation-seat';
      const id = seat
        ? `object:workflow-chair-${objectPrefix}-${index + 1}`
        : partIndex === 0
          ? workstationId
          : `${workstationId}:part-${partIndex}`;
      return {
        ...part,
        id,
        roomId: room.id,
        runtime: {
          ...part.runtime,
          ...(partIndex
            ? { targetObjectId: workstationId }
            : {
                behavior: 'executing' as const,
                description: `Execution workstation ${index + 1} for workflow ${workflowId}.`,
                logs: createWorkflowLogPreview(runtimeContext),
                recentEvents: createWorkflowEventPreview(runtimeContext),
              }),
          runId: runtimeContext?.run.id,
          workflowId,
        },
      };
    });
    if (!assemblyPlacementIssue(map, parts)) map.objects.push(...parts);
  }
}

function clampPointToRoom(
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number],
  point: { x: number; y: number },
  size: { width: number; height: number }
) {
  return {
    x: Math.min(
      Math.max(point.x, room.bounds.x + 1),
      room.bounds.x + room.bounds.width - size.width - 1
    ),
    y: Math.min(
      Math.max(point.y, room.bounds.y + 2),
      room.bounds.y + room.bounds.height - size.height - 1
    ),
  };
}

function findWorkflowTargetObject(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  workflowId: string,
  behavior: NonNullable<
    ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']
  >['behavior'],
  agentIndex: number,
  occupiedDeskIds: ReadonlySet<string>
) {
  const desiredRoles =
    behavior === 'approval' || behavior === 'planning'
      ? new Set<ObservatoryFurnitureBehaviorRole>(['planning'])
      : new Set<ObservatoryFurnitureBehaviorRole>(['computer', 'runtime']);
  const targetBehavior =
    behavior === 'approval' || behavior === 'planning' ? 'planning' : 'executing';
  // Allocate the desk once, even if its monitor and keyboard both match.
  if (targetBehavior === 'executing') {
    const desks = map.objects.filter((object) => object.runtime?.role === 'workstation');
    const assigned = desks.filter(
      (desk) =>
        desk.runtime?.workflowId === workflowId ||
        map.rooms.some((room) => room.id === desk.roomId && room.runtime?.workflowId === workflowId)
    );
    // Agents in a second workflow can have the same per-workflow index.
    // Exhaust unclaimed desks on the floor before sharing a target.
    const available = (desk: (typeof desks)[number]) => !occupiedDeskIds.has(desk.id);
    if (desks.length)
      return assigned.find(available) ?? desks.find(available) ?? desks[agentIndex % desks.length];
  }
  const objects = map.objects
    .filter((object) => {
      if (object.runtime?.workflowId === workflowId && object.runtime.behavior === targetBehavior) {
        return true;
      }

      return desiredRoles.has(classifyObjectBehaviorRole(object.assetId));
    })
    .sort((left, right) => left.id.localeCompare(right.id));

  return objects[agentIndex % Math.max(objects.length, 1)];
}

function pickWorkflowStagingPoint(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number],
  agentId: string,
  seed: number
) {
  const preferred = [
    {
      x: room.bounds.x + 1 + (seed % Math.max(1, room.bounds.width - 2)),
      y: room.bounds.y + room.bounds.height - 2,
    },
    { x: room.bounds.x + 1, y: room.bounds.y + 2 + (seed % Math.max(1, room.bounds.height - 3)) },
    {
      x: room.bounds.x + room.bounds.width - 2,
      y: room.bounds.y + 2 + (seed % Math.max(1, room.bounds.height - 3)),
    },
  ];

  for (const point of preferred) {
    if (isLayoutGridWalkable(map, point)) {
      return point;
    }
  }

  return pickRoomRoamPoint(map, room, agentId, seed);
}

function mapRunToAgentBehavior(
  run: RunSessionSummary
): NonNullable<
  ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']
>['behavior'] {
  if (isTerminalRunStatus(run.status)) {
    return 'ambient';
  }

  if (run.status === 'waiting_for_approval') {
    return 'approval';
  }

  if (
    run.status === 'created' ||
    run.status === 'queued' ||
    run.status === 'paused' ||
    run.status === 'cancelling'
  ) {
    return 'planning';
  }

  return run.status === 'running' ? 'working' : 'ambient';
}

function mapRunToAgentStatus(
  run: RunSessionSummary
): ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['status'] {
  if (run.status === 'failed' || run.status === 'cancelled') {
    return 'error';
  }

  if (run.status === 'completed') {
    return 'complete';
  }

  if (run.status === 'waiting_for_approval' || run.status === 'paused') {
    return 'blocked';
  }

  if (run.status === 'running') {
    return 'working';
  }

  return 'idle';
}

function describeRunAssignment(
  run: RunSessionSummary,
  behavior: NonNullable<
    ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']
  >['behavior']
) {
  if (run.status === 'completed') {
    return `Historical completed run ${run.id}; select the room or agent to inspect captured logs.`;
  }

  if (run.status === 'failed' || run.status === 'cancelled') {
    return `Historical ${run.status} run ${run.id}; select the room or agent to inspect failure context.`;
  }

  if (isWorkingBehavior(behavior)) {
    return `Executing run ${run.id} at a workflow workstation.`;
  }

  if (behavior === 'approval') {
    return `Waiting for approval on run ${run.id}; placed at the planning board.`;
  }

  return `Planning or queued for run ${run.id}; placed at the workflow whiteboard.`;
}

function createAgentEventPreview(
  agentId: string,
  runtimeContext: ObservatoryRuntimeRunContext | undefined
) {
  return (runtimeContext?.events ?? [])
    .filter((event) => !event.agentId || event.agentId === agentId)
    .slice(-8)
    .map((event) => formatRuntimeEventPreview(event));
}

function createWorkflowEventPreview(runtimeContext: ObservatoryRuntimeRunContext | undefined) {
  return (runtimeContext?.events ?? []).slice(-12).map((event) => formatRuntimeEventPreview(event));
}

function createAgentLogPreview(
  agentId: string,
  runtimeContext: ObservatoryRuntimeRunContext | undefined
) {
  const normalizedAgentId = agentId.toLowerCase();
  const matchingLogs = (runtimeContext?.logs ?? [])
    .filter((line) => line.toLowerCase().includes(normalizedAgentId))
    .slice(-8);

  if (matchingLogs.length > 0) {
    return matchingLogs;
  }

  return (runtimeContext?.logs ?? []).slice(-5);
}

function createWorkflowLogPreview(runtimeContext: ObservatoryRuntimeRunContext | undefined) {
  return (runtimeContext?.logs ?? []).slice(-12);
}

function formatRuntimeEventPreview(event: ObservatoryRuntimeEventContext) {
  const time = event.timestamp
    ? new Date(event.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;
  return [time, event.message || event.eventType].filter(Boolean).join(' · ');
}

function sanitizeRuntimeId(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'unknown'
  );
}

function deriveRuntimeAgentPosition(
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number] | undefined,
  index: number
) {
  if (!room) {
    return { x: 2 + index * 2, y: 2 };
  }

  const usableWidth = Math.max(1, room.bounds.width - 4);
  const usableHeight = Math.max(1, room.bounds.height - 4);

  return {
    x: room.bounds.x + 2 + ((index * 2) % usableWidth),
    y: room.bounds.y + 2 + (Math.floor((index * 2) / usableWidth) % usableHeight),
  };
}
