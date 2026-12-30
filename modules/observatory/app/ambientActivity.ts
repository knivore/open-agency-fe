import { type ObservatoryAgentVisualState } from '@/modules/observatory/engine/rendering/agentVisualState';
import {
  resolveObservatoryObjectInteraction,
  observatoryRoomInteriorBounds,
} from '@/modules/observatory/engine/rendering/agentBehaviorTargets';
import type { ObservatoryAssetDefinition } from '@/modules/observatory/engine/assets/assetRegistry';
import type { ObservatoryLayoutDocument } from '@/modules/observatory/engine/world/layoutTypes';
import {
  type ObservatoryFurnitureBehaviorRole,
  isWorkingBehavior,
  pickObjectAdjacentWalkablePoint,
  pickRoomRoamPoint,
  isLayoutGridWalkable,
  classifyObjectBehaviorRole,
  hashString,
} from './runtimeBehavior';

type ObservatoryAmbientInteractionKind =
  | 'books'
  | 'chair'
  | 'coffee'
  | 'computer'
  | 'cup'
  | 'fridge'
  | 'plant'
  | 'server'
  | 'surface'
  | 'tv'
  | 'water'
  | 'whiteboard';

type ObservatoryAmbientRoomContext =
  | 'commonWork'
  | 'connector'
  | 'corridor'
  | 'executive'
  | 'generic'
  | 'meeting'
  | 'pantry'
  | 'planning'
  | 'reception'
  | 'runtimeLab'
  | 'smallMeeting'
  | 'warRoom';

type ObservatoryAmbientBehaviorKind = 'look' | 'object' | 'pause' | 'read' | 'roam';

export function createAmbientAgentVisualStates(
  layout: ObservatoryLayoutDocument | null,
  assetsById: Map<string, ObservatoryAssetDefinition>,
  tick: number,
  enabled: boolean,
  socialState: AmbientSocialState
): ObservatoryAgentVisualState[] {
  if (!enabled) {
    return [];
  }

  const map = layout?.world.maps[0];

  if (!map || map.agents.length === 0 || map.rooms.length === 0) {
    return [];
  }

  // Only idle agents take roaming turns. On the collaboration floor the
  // other three agents are assigned to workflows and never consume a turn.
  const roamers = map.agents.filter(
    (agent) => !agent.runtime?.behavior || agent.runtime.behavior === 'ambient'
  );
  const turns = Math.max(roamers.length, 1);
  const movingAgent = roamers[tick % turns];
  const round = Math.floor(tick / turns);
  const socialPlan = updateAmbientSocialState(map, tick, socialState);

  return map.agents.map((agent, index) => {
    const runtimeState = createRuntimeAgentVisualState(map, agent, index, assetsById, tick);

    if (runtimeState) {
      return runtimeState;
    }

    const socialParticipant = socialPlan?.participantIds.has(agent.id) ?? false;
    const targetRoom = socialParticipant
      ? map.rooms.find((room) => room.id === socialPlan?.roomId)
      : pickAgentAmbientRoom(map, agent, round);
    const behavior = socialParticipant
      ? 'pause'
      : movingAgent === agent && targetRoom && round % 3 === 0
        ? 'object'
        : pickAmbientBehaviorKind(agent.id, tick + index, Boolean(targetRoom));
    const shouldMove =
      (socialParticipant || (agent === movingAgent && shouldAmbientBehaviorMove(behavior))) &&
      Boolean(targetRoom);
    const interactionObject =
      targetRoom && behavior === 'object'
        ? pickAmbientInteractionObject(
            map.objects.filter((object) => object.roomId === targetRoom.id),
            agent.id,
            tick + index
          )
        : undefined;
    const ambientInteractionTargetPoint =
      !socialParticipant && shouldMove && interactionObject
        ? pickObjectAdjacentWalkablePoint(
            map,
            interactionObject,
            agent.id,
            agent.position,
            assetsById,
            tick + index
          )
        : undefined;
    const ambientRoamTargetPoint =
      !socialParticipant && shouldMove && !ambientInteractionTargetPoint && targetRoom
        ? pickRoomRoamPoint(map, targetRoom, agent.id, tick + index)
        : undefined;
    const socialChatActive =
      socialParticipant && socialPlan ? tick >= socialPlan.chatStartsAtTick : false;
    const socialParticipantIndex =
      socialParticipant && socialPlan
        ? (socialPlan.participantIndexByAgentId.get(agent.id) ?? index)
        : index;
    const socialSpeakerIndex =
      socialPlan && socialPlan.participantIds.size > 0 ? tick % socialPlan.participantIds.size : -1;
    const socialSpeechMessage =
      socialChatActive && socialPlan && socialParticipantIndex === socialSpeakerIndex
        ? pickAmbientSocialMessage(
            socialPlan.kind,
            socialParticipantIndex,
            socialPlan.participantIds.size,
            tick,
            targetRoom
          )
        : undefined;
    const ambientInteractionSpeechMessage =
      !socialParticipant &&
      interactionObject &&
      shouldMove &&
      shouldAmbientInteractionSpeak(interactionObject, targetRoom, tick + index)
        ? pickAmbientInteractionMessage(interactionObject, targetRoom, tick + index)
        : undefined;
    const speechMessage = socialSpeechMessage ?? ambientInteractionSpeechMessage;
    const speechTone =
      socialSpeechMessage && targetRoom
        ? pickAmbientChatSpeechTone(targetRoom)
        : ambientInteractionSpeechMessage && interactionObject
          ? pickAmbientInteractionSpeechTone(interactionObject)
          : undefined;
    const action = socialParticipant
      ? 'idle'
      : pickAmbientActionForBehavior(behavior, interactionObject, tick + index);
    const targetPoint =
      socialPlan?.targetPointByAgentId.get(agent.id) ??
      ambientInteractionTargetPoint ??
      ambientRoamTargetPoint;

    return {
      action,
      agentId: agent.id,
      direction:
        socialPlan?.directionByAgentId.get(agent.id) ??
        (ambientInteractionTargetPoint && interactionObject
          ? pickDirectionBetweenPoints(ambientInteractionTargetPoint, interactionObject.position)
          : targetPoint
            ? pickDirectionBetweenPoints(
                targetPoint,
                socialPlan?.centerPoint ?? ambientInteractionTargetPoint ?? targetPoint
              )
            : pickAmbientDirection(tick + index)),
      movementKey: shouldMove
        ? socialPlan?.participantIds.has(agent.id)
          ? `ambient-chat:${socialPlan.id}:${agent.id}`
          : ambientInteractionTargetPoint && interactionObject
            ? `ambient-object:${agent.id}:${interactionObject.id}:${ambientInteractionTargetPoint.x}:${ambientInteractionTargetPoint.y}:${tick}`
            : ambientRoamTargetPoint
              ? `ambient-roam:${agent.id}:${targetRoom?.id}:${ambientRoamTargetPoint.x}:${ambientRoamTargetPoint.y}:${tick}`
              : `ambient:${agent.id}:${targetRoom?.id}:${tick}`
        : undefined,
      speechDurationMs: socialSpeechMessage
        ? 8_000
        : ambientInteractionSpeechMessage
          ? 5_500
          : undefined,
      speechGroupKey: socialChatActive && socialPlan ? socialPlan.id : undefined,
      speechKey:
        socialChatActive && socialPlan
          ? `${socialPlan.id}:${agent.id}:${tick}`
          : ambientInteractionSpeechMessage && interactionObject
            ? `ambient-object:${interactionObject.id}:${agent.id}:${tick}`
            : undefined,
      speechMessage,
      speechTone,
      status: 'idle',
      targetPoint,
      targetObjectId: shouldMove ? interactionObject?.id : undefined,
      targetRoomId: shouldMove && !targetPoint ? targetRoom?.id : undefined,
    };
  });
}

export interface AmbientSocialState {
  activePlan: AmbientSocialPlan | null;
  lastEnqueueTick: number;
  lastPollTick: number;
  queuedAgentIds: string[];
}

interface AmbientSocialPlan {
  chatStartsAtTick: number;
  centerPoint: { x: number; y: number };
  directionByAgentId: Map<string, ObservatoryAgentVisualState['direction']>;
  expiresAtTick: number;
  id: string;
  kind: 'group' | 'pair';
  participantIndexByAgentId: Map<string, number>;
  participantIds: Set<string>;
  roomId: string;
  targetPointByAgentId: Map<string, { x: number; y: number }>;
}

export function createAmbientSocialState(): AmbientSocialState {
  return {
    activePlan: null,
    lastEnqueueTick: -1,
    lastPollTick: -1,
    queuedAgentIds: [],
  };
}

function createRuntimeAgentVisualState(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  agent: ObservatoryLayoutDocument['world']['maps'][number]['agents'][number],
  index: number,
  assetsById: Map<string, ObservatoryAssetDefinition>,
  tick: number
): ObservatoryAgentVisualState | null {
  const runtime = agent.runtime;
  const behavior = runtime?.behavior;

  if (!runtime || !behavior || behavior === 'ambient') {
    return null;
  }

  const targetObject = runtime.targetObjectId
    ? map.objects.find((object) => object.id === runtime.targetObjectId)
    : undefined;
  const interaction = targetObject
    ? resolveObservatoryObjectInteraction(map, targetObject, {
        assetsById,
        fromPoint: agent.position,
      })
    : null;
  const targetPoint = interaction?.point ?? agent.position;
  const action = isWorkingBehavior(behavior)
    ? (interaction?.action ?? 'idle')
    : pickInteractionAction(targetObject, behavior, tick + index);
  const speechMessage = pickRuntimeAgentSpeechMessage(map, agent, behavior, tick + index);
  const speechTone = pickRuntimeAgentSpeechTone(behavior, targetObject);

  return {
    action,
    targetObjectId: targetObject?.id,
    agentId: agent.id,
    attention: behavior === 'approval' ? 'approval' : 'thinking',
    direction: interaction?.direction ?? pickDirectionBetweenPoints(agent.position, targetPoint),
    movementKey: isWorkingBehavior(behavior)
      ? `runtime-working:${agent.id}:${runtime.runId ?? 'run'}:${targetPoint.x}:${targetPoint.y}`
      : `runtime:${agent.id}:${runtime.runId ?? 'run'}:${targetPoint.x}:${targetPoint.y}:${tick}`,
    speechDurationMs: speechMessage ? 5_600 : undefined,
    speechKey: speechMessage
      ? `runtime-chat:${agent.id}:${runtime.runId ?? runtime.workflowId ?? 'run'}:${tick}`
      : undefined,
    speechMessage,
    speechTone,
    status: agent.status,
    targetPoint,
    targetRoomId: agent.roomId,
    taskTitle: isWorkingBehavior(behavior) ? 'Working at computer' : 'Planning workflow',
  };
}

export function enrichRuntimeAgentVisualStateWithChatter(
  map: ObservatoryLayoutDocument['world']['maps'][number] | undefined,
  agentState: ObservatoryAgentVisualState,
  seed: number
): ObservatoryAgentVisualState {
  if (agentState.speechMessage || !map) {
    return agentState;
  }

  const layoutAgent = map.agents.find((agent) => agent.id === agentState.agentId);
  const behavior = layoutAgent?.runtime?.behavior;

  if (!layoutAgent || !behavior || behavior === 'ambient') {
    return agentState;
  }

  const targetObject = layoutAgent.runtime?.targetObjectId
    ? map.objects.find((object) => object.id === layoutAgent.runtime?.targetObjectId)
    : undefined;
  const speechMessage = pickRuntimeAgentSpeechMessage(map, layoutAgent, behavior, seed);

  if (!speechMessage) {
    return agentState;
  }

  return {
    ...agentState,
    speechDurationMs: 5_600,
    speechKey: `runtime-chat:${layoutAgent.id}:${layoutAgent.runtime?.runId ?? layoutAgent.runtime?.workflowId ?? 'run'}:${seed}`,
    speechMessage,
    speechTone: pickRuntimeAgentSpeechTone(behavior, targetObject),
  };
}

function pickRuntimeAgentSpeechMessage(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  agent: ObservatoryLayoutDocument['world']['maps'][number]['agents'][number],
  behavior: NonNullable<
    ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']
  >['behavior'],
  seed: number
) {
  const runtime = agent.runtime;

  if (!runtime || behavior === 'ambient') {
    return undefined;
  }

  if (seed % 3 !== 0) {
    return undefined;
  }

  const runtimeLine = pickRuntimeMetadataSpeechLine(runtime, seed);
  if (runtimeLine) {
    return runtimeLine;
  }

  const workflowPeerCount =
    runtime.workflowId && map.agents.length > 1
      ? map.agents.filter((candidate) => candidate.runtime?.workflowId === runtime.workflowId)
          .length
      : 0;
  const messages =
    behavior === 'approval'
      ? [
          'Waiting on approval.',
          'Need a decision here.',
          'Approval gate is next.',
          'Can someone review this?',
        ]
      : behavior === 'planning'
        ? [
            'Scope check.',
            'Planning the next node.',
            'Let us keep it small.',
            'I am lining up the steps.',
          ]
        : workflowPeerCount > 1
          ? [
              'Quick sync on this run.',
              'I can take the next step.',
              'Any blockers?',
              'Checking the handoff.',
              'Run state looks steady.',
              'I am watching the logs.',
            ]
          : [
              'Working through the run.',
              'Checking the logs.',
              'Next task is queued.',
              'Keeping the run moving.',
            ];

  return messages[(hashString(`${agent.id}:${behavior}:${seed}`) + seed) % messages.length];
}

function pickRuntimeMetadataSpeechLine(
  runtime: NonNullable<
    ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']
  >,
  seed: number
) {
  const sourceLines = [...(runtime.logs ?? []), ...(runtime.recentEvents ?? [])]
    .map(cleanRuntimeSpeechLine)
    .filter((line): line is string => Boolean(line));

  if (sourceLines.length === 0) {
    return undefined;
  }

  return sourceLines[
    (hashString(`${runtime.runId ?? runtime.workflowId ?? 'runtime'}:${seed}`) + seed) %
      sourceLines.length
  ];
}

function cleanRuntimeSpeechLine(line: string) {
  const withoutTimestamp = line
    .replace(/^\d{1,2}:\d{2}\s*(?:AM|PM)?\s*[·-]\s*/i, '')
    .replace(/^\[[^\]]+\]\s*/, '')
    .trim();
  const normalized = withoutTimestamp || line.trim();

  if (!normalized) {
    return undefined;
  }

  return normalized.length > 72 ? `${normalized.slice(0, 71)}...` : normalized;
}

function pickRuntimeAgentSpeechTone(
  behavior: NonNullable<
    ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']
  >['behavior'],
  targetObject: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number] | undefined
): ObservatoryAgentVisualState['speechTone'] {
  if (behavior === 'planning' || behavior === 'approval') {
    return 'planning';
  }

  if (targetObject && classifyObjectBehaviorRole(targetObject.assetId) === 'runtime') {
    return 'runtime';
  }

  return isWorkingBehavior(behavior) ? 'computer' : 'chat';
}

function pickAgentAmbientRoom(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  agent: ObservatoryLayoutDocument['world']['maps'][number]['agents'][number],
  seed: number
) {
  const currentRoom = agent.roomId
    ? map.rooms.find((candidate) => candidate.id === agent.roomId)
    : undefined;
  const ambientRooms = map.rooms.filter((room) => !room.runtime?.workflowId);
  if (!ambientRooms.length) return currentRoom;
  // Advance by turn, not by the agent's absolute tick. Otherwise an even
  // number of agents and rooms can permanently pin an agent to the pantry.
  const start = currentRoom ? ambientRooms.indexOf(currentRoom) : -1;
  const offset = start >= 0 ? start + 1 : hashString(agent.id);
  return ambientRooms[(offset + seed) % ambientRooms.length];
}

function pickAmbientBehaviorKind(
  agentId: string,
  seed: number,
  hasTargetRoom: boolean
): ObservatoryAmbientBehaviorKind {
  if (!hasTargetRoom) {
    return 'pause';
  }

  const roll = hashString(`ambient-behavior:${agentId}:${seed}`) % 100;

  if (roll < 24) {
    return 'pause';
  }

  if (roll < 40) {
    return 'look';
  }

  if (roll < 52) {
    return 'read';
  }

  if (roll < 76) {
    return 'roam';
  }

  return 'object';
}

function shouldAmbientBehaviorMove(behavior: ObservatoryAmbientBehaviorKind) {
  return behavior === 'object' || behavior === 'roam';
}

function shouldAmbientInteractionSpeak(
  object: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number],
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number] | undefined,
  seed: number
) {
  const context = classifyAmbientRoomContext(room);
  const kind = classifyAmbientInteractionKind(object);
  const baseChance =
    context === 'pantry' || context === 'planning'
      ? 38
      : context === 'runtimeLab' || context === 'warRoom'
        ? 32
        : 26;
  const objectBonus = kind === 'plant' || kind === 'surface' ? -10 : kind === 'whiteboard' ? 8 : 0;
  const chance = Math.max(12, Math.min(48, baseChance + objectBonus));
  return hashString(`ambient-speech:${object.id}:${seed}`) % 100 < chance;
}

function pickAmbientActionForBehavior(
  behavior: ObservatoryAmbientBehaviorKind,
  interactionObject:
    | ObservatoryLayoutDocument['world']['maps'][number]['objects'][number]
    | undefined,
  seed: number
): ObservatoryAgentVisualState['action'] {
  if (behavior === 'object') {
    return pickInteractionAction(interactionObject, 'ambient', seed);
  }

  if (behavior === 'read') {
    return 'reading';
  }

  if (behavior === 'look') {
    return seed % 4 === 0 ? 'phone' : 'idle';
  }

  return 'idle';
}

function updateAmbientSocialState(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  tick: number,
  state: AmbientSocialState
): AmbientSocialPlan | null {
  const socialAgents = map.agents.filter(
    (agent) => agent.status === 'idle' && (!agent.runtime || agent.runtime.behavior === 'ambient')
  );
  const socialAgentIds = new Set(socialAgents.map((agent) => agent.id));

  if (socialAgents.length < 2) {
    state.activePlan = null;
    state.queuedAgentIds = [];
    return null;
  }

  state.queuedAgentIds = state.queuedAgentIds.filter((agentId) => socialAgentIds.has(agentId));

  if (state.activePlan && tick <= state.activePlan.expiresAtTick) {
    return state.activePlan;
  }

  state.activePlan = null;

  if (tick > 0 && tick - state.lastEnqueueTick >= 2) {
    const nextQueuedAgent = pickAmbientChatQueueCandidate(socialAgents, state.queuedAgentIds, tick);

    if (nextQueuedAgent) {
      state.queuedAgentIds.push(nextQueuedAgent.id);
      state.lastEnqueueTick = tick;
    }
  }

  if (tick <= 0 || tick - state.lastPollTick < 2 || state.queuedAgentIds.length < 2) {
    return null;
  }

  state.lastPollTick = tick;
  const participantCount = pickAmbientChatParticipantCount(state.queuedAgentIds.length, tick);
  const participantIds = state.queuedAgentIds.slice(0, participantCount);
  state.queuedAgentIds = state.queuedAgentIds.slice(participantCount);
  const participants = participantIds
    .map((agentId) => socialAgents.find((agent) => agent.id === agentId))
    .filter(
      (agent): agent is ObservatoryLayoutDocument['world']['maps'][number]['agents'][number] =>
        Boolean(agent)
    );

  if (participants.length < 2) {
    return null;
  }

  state.activePlan = createAmbientSocialPlanForParticipants(
    map,
    participants,
    tick,
    participants.length > 2 ? 'group' : 'pair'
  );
  return state.activePlan;
}

function pickAmbientChatQueueCandidate(
  agents: ObservatoryLayoutDocument['world']['maps'][number]['agents'],
  queuedAgentIds: string[],
  tick: number
) {
  const queued = new Set(queuedAgentIds);
  const candidates = agents.filter((agent) => !queued.has(agent.id));

  if (candidates.length === 0) {
    return null;
  }

  return candidates.sort(
    (left, right) =>
      hashString(`chat-queue:${tick}:${left.id}`) - hashString(`chat-queue:${tick}:${right.id}`) ||
      left.id.localeCompare(right.id)
  )[0];
}

function pickAmbientChatParticipantCount(queuedCount: number, tick: number) {
  if (queuedCount >= 4 && tick % 3 === 0) {
    return 4;
  }

  if (queuedCount >= 3 && tick % 2 === 0) {
    return 3;
  }

  return 2;
}

function createAmbientSocialPlanForParticipants(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  participants: ObservatoryLayoutDocument['world']['maps'][number]['agents'],
  tick: number,
  kind: AmbientSocialPlan['kind']
): AmbientSocialPlan | null {
  const room = pickAmbientSocialRoom(map, participants, tick, kind);

  if (!room) {
    return null;
  }

  const formation = pickAmbientSocialFormation(map, room, participants.length, tick);

  if (!formation) {
    return null;
  }

  const { centerPoint } = formation;
  const targetPointByAgentId = new Map(
    participants.map((agent, index) => [agent.id, formation.targetPoints[index] ?? centerPoint])
  );
  const chatStartsAtTick = tick + 3;

  return {
    chatStartsAtTick,
    centerPoint,
    directionByAgentId: new Map(
      participants.map((agent) => [
        agent.id,
        pickDirectionBetweenPoints(targetPointByAgentId.get(agent.id) ?? centerPoint, centerPoint),
      ])
    ),
    expiresAtTick: chatStartsAtTick + 5,
    id: `${kind}:${tick}:${participants.map((agent) => agent.id).join(':')}`,
    kind,
    participantIndexByAgentId: new Map(participants.map((agent, index) => [agent.id, index])),
    participantIds: new Set(participants.map((agent) => agent.id)),
    roomId: room.id,
    targetPointByAgentId,
  };
}

function pickAmbientSocialRoom(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  participants: ObservatoryLayoutDocument['world']['maps'][number]['agents'],
  tick: number,
  kind: AmbientSocialPlan['kind']
) {
  const participantRoomIds = new Set(participants.map((agent) => agent.roomId).filter(Boolean));
  const candidateRooms = map.rooms
    .filter((room) => !room.runtime?.workflowId)
    .filter((room) => kind === 'pair' || room.bounds.width * room.bounds.height >= 35)
    .sort((left, right) => {
      const leftCurrent = participantRoomIds.has(left.id) ? 0 : 1;
      const rightCurrent = participantRoomIds.has(right.id) ? 0 : 1;
      const leftKindPriority = left.kind === 'commons' ? 0 : left.kind === 'workspace' ? 1 : 2;
      const rightKindPriority = right.kind === 'commons' ? 0 : right.kind === 'workspace' ? 1 : 2;

      return (
        leftCurrent - rightCurrent ||
        leftKindPriority - rightKindPriority ||
        hashString(`${tick}:${left.id}`) - hashString(`${tick}:${right.id}`) ||
        left.id.localeCompare(right.id)
      );
    });

  return candidateRooms[0] ?? map.rooms[0];
}

function pickAmbientSocialFormation(
  map: ObservatoryLayoutDocument['world']['maps'][number],
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number],
  participantCount: number,
  seed: number
) {
  const interior = observatoryRoomInteriorBounds(room);
  const preferred = {
    x: Math.round((interior.minX + interior.maxX) / 2),
    y: Math.round((interior.minY + interior.maxY) / 2),
  };

  const centerCandidates = createAmbientSocialCenterCandidates(interior, preferred, seed);
  const offsetSets = createAmbientSocialFormationOffsetSets(participantCount, seed);

  for (const centerPoint of centerCandidates) {
    if (!isLayoutGridWalkable(map, centerPoint)) {
      continue;
    }

    for (const offsets of offsetSets) {
      const targetPoints = offsets.map((offset) => ({
        x: centerPoint.x + offset.x,
        y: centerPoint.y + offset.y,
      }));

      if (
        targetPoints.every(
          (point) =>
            point.x >= interior.minX &&
            point.x <= interior.maxX &&
            point.y >= interior.minY &&
            point.y <= interior.maxY &&
            isLayoutGridWalkable(map, point)
        )
      ) {
        return { centerPoint, targetPoints };
      }
    }
  }

  return null;
}

function createAmbientSocialCenterCandidates(
  interior: ReturnType<typeof observatoryRoomInteriorBounds>,
  preferred: { x: number; y: number },
  seed: number
) {
  const candidates: Array<{ x: number; y: number }> = [];

  for (let y = interior.minY; y <= interior.maxY; y += 1) {
    for (let x = interior.minX; x <= interior.maxX; x += 1) {
      candidates.push({ x, y });
    }
  }

  return candidates.sort((left, right) => {
    const leftDistance = Math.abs(left.x - preferred.x) + Math.abs(left.y - preferred.y);
    const rightDistance = Math.abs(right.x - preferred.x) + Math.abs(right.y - preferred.y);

    return (
      leftDistance - rightDistance ||
      hashString(`${seed}:${left.x}:${left.y}`) - hashString(`${seed}:${right.x}:${right.y}`)
    );
  });
}

function createAmbientSocialFormationOffsetSets(participantCount: number, seed: number) {
  const pairHorizontal = [
    { x: -1, y: 0 },
    { x: 1, y: 0 },
  ];
  const pairVertical = [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
  ];
  const cardinal = [
    { x: -1, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: -1 },
    { x: 0, y: 1 },
  ];
  const groupTriangle = [
    { x: -1, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: -1 },
  ];

  if (participantCount <= 2) {
    return seed % 2 === 0 ? [pairHorizontal, pairVertical] : [pairVertical, pairHorizontal];
  }

  if (participantCount === 3) {
    return [
      groupTriangle,
      [
        { x: -1, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
      ],
    ];
  }

  return [cardinal];
}

function pickAmbientSocialMessage(
  kind: AmbientSocialPlan['kind'],
  index: number,
  total: number,
  seed: number,
  room?: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number]
) {
  const roomMessages = pickAmbientChatRoomMessages(room);
  const pairMessages = [
    'Quick sync?',
    'I have an idea.',
    'That looks right.',
    'Let me check.',
    'Could use your take.',
    'What do you think?',
    'Good point.',
    'I can follow up.',
    'Tiny update.',
    'One concern.',
    'That unblocks me.',
    'Let us keep it small.',
  ];
  const groupMessages = [
    `Standup ${index + 1}/${total}`,
    'What changed?',
    'Next step?',
    'Looks good.',
    'I can take that.',
    'Any blockers?',
    'Let us split it.',
    'Who owns this?',
    'Ship the small part.',
    'Park the risky bit.',
    'Align on scope.',
    'Call the dependency.',
    'Watch the handoff.',
  ];
  const messages = [...roomMessages, ...(kind === 'group' ? groupMessages : pairMessages)];
  return messages[(seed + index) % messages.length];
}

function pickAmbientChatRoomMessages(
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number] | undefined
) {
  const messagesByContext: Record<ObservatoryAmbientRoomContext, string[]> = {
    commonWork: ['Desk sync.', 'Compare the run.', 'Work area check.', 'One queue item.'],
    connector: ['Passing note.', 'Quick hallway sync.', 'On my way.', 'Route is clear.'],
    corridor: ['Corridor sync.', 'Keep it brief.', 'Passing update.', 'Next room?'],
    executive: ['Decision point.', 'Executive check.', 'Escalate this?', 'One crisp option.'],
    generic: ['Small sync.', 'Need a second look.', 'I saw the same.', 'Let us decide.'],
    meeting: ['Meeting note.', 'Agenda item?', 'Decision needed.', 'Action owner?'],
    pantry: ['Coffee sync?', 'Refill first.', 'Pantry vote?', 'Short break sync.'],
    planning: ['Board says no.', 'Move the sticky.', 'Scope it here.', 'Mark the risk.'],
    reception: ['Front desk note.', 'Visitor status?', 'Welcome flow OK.', 'Check the queue.'],
    runtimeLab: ['Logs are quiet.', 'Check the run.', 'Queue looks clear.', 'Trace it once.'],
    smallMeeting: ['Tight agenda.', 'Small room sync.', 'Two points max.', 'Decision first.'],
    warRoom: ['Incident view.', 'Watch the graph.', 'Triage this.', 'Keep the channel clear.'],
  };

  return messagesByContext[classifyAmbientRoomContext(room)];
}

function pickAmbientChatSpeechTone(
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number]
): ObservatoryAgentVisualState['speechTone'] {
  const context = classifyAmbientRoomContext(room);

  if (context === 'pantry') {
    return 'pantry';
  }

  if (context === 'planning' || context === 'meeting' || context === 'smallMeeting') {
    return 'planning';
  }

  if (context === 'runtimeLab' || context === 'warRoom') {
    return 'runtime';
  }

  return 'chat';
}

function pickAmbientInteractionMessage(
  object: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number],
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number] | undefined,
  seed: number
) {
  const kind = classifyAmbientInteractionKind(object);
  const context = classifyAmbientRoomContext(room);
  const messages = pickAmbientInteractionMessageSet(kind, context, object);
  const suffix = seed % 6 === 0 ? pickAmbientInteractionRoomSuffix(context) : '';
  return `${messages[(hashString(`${object.id}:${seed}`) + seed) % messages.length]}${suffix}`;
}

function pickAmbientInteractionMessageSet(
  kind: ObservatoryAmbientInteractionKind,
  context: ObservatoryAmbientRoomContext,
  object: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number]
) {
  const objectText = object.id.toLowerCase();
  const specificMessages = pickSpecificAmbientObjectMessages(objectText);

  if (specificMessages.length > 0) {
    return specificMessages;
  }

  const messagesByContextAndKind: Partial<
    Record<
      ObservatoryAmbientRoomContext,
      Partial<Record<ObservatoryAmbientInteractionKind, string[]>>
    >
  > = {
    commonWork: {
      books: ['Reference for desk 3.', 'Old note, useful.', 'Bookmark the handoff.'],
      chair: ['Phone break.', 'Seat check.', 'Scrolling a note.'],
      computer: ['Desk queue clear.', 'Local run looks good.', 'Terminal is quiet.'],
      plant: ['Work area plant OK.', 'Tiny desk reset.', 'Plant break.'],
      surface: ['Clearing the workstation.', 'Desk is staged.', 'Leaving the handoff note.'],
      tv: ['Shared metric steady.', 'Team board looks normal.', 'Wall monitor is calm.'],
      whiteboard: ['Common plan updated.', 'Team board says wait.', 'Move the shared sticky.'],
    },
    connector: {
      plant: ['Connector plant check.', 'This corner is calm.', 'Green marker here.'],
      books: ['Cabinet check.', 'Connector storage OK.', 'Found the spare note.'],
      surface: ['Passing table clear.', 'No blocker here.', 'Drop point is empty.'],
    },
    corridor: {
      surface: ['Corridor drop clear.', 'No handoff note.', 'Passing update.'],
      tv: ['Hall display steady.', 'Route board OK.', 'No alert here.'],
    },
    executive: {
      computer: ['Executive console ready.', 'Decision view is open.', 'High-level run clean.'],
      plant: ['Executive plant OK.', 'Room reset complete.', 'Quiet corner.'],
      server: ['Private rack stable.', 'No tower alert.', 'Server status green.'],
      whiteboard: ['Decision map updated.', 'Exec risk noted.', 'Option B needs proof.'],
    },
    meeting: {
      chair: ['Waiting for the room.', 'Phone on silent.', 'Seat taken.'],
      computer: ['Meeting screen ready.', 'Shared deck is open.', 'Table console awake.'],
      plant: ['Room reset done.', 'Plant is fine.', 'Meeting room looks ready.'],
      whiteboard: ['Agenda on board.', 'Action owner marked.', 'Decision box drawn.'],
    },
    pantry: {
      chair: ['Break seat.', 'Scrolling while waiting.', 'Short rest.'],
      coffee: ['Coffee loop steady.', 'Fresh pot soon.', 'Caffeine check.'],
      cup: ['Cup stock OK.', 'Clean cup found.', 'Condiments topped.'],
      fridge: ['Fridge check.', 'Snack audit done.', 'Cold storage OK.'],
      surface: ['Counter is clear.', 'Pantry counter reset.', 'Crumbs handled.'],
      water: ['Cooler looks full.', 'Water break.', 'Refill complete.'],
    },
    planning: {
      books: ['Looking up the plan.', 'Old note helps.', 'Reference found.'],
      chair: ['Reviewing notes.', 'Planning pause.', 'Phone note saved.'],
      surface: ['Planning table ready.', 'Sticky notes staged.', 'Agenda pad clear.'],
      tv: ['Studio display ready.', 'Preview screen steady.', 'Screen framing OK.'],
      whiteboard: ['Sketching the plan.', 'Risk goes here.', 'Plan looks cleaner.'],
    },
    reception: {
      books: ['Visitor note found.', 'Front desk log checked.', 'Reception reference ready.'],
      chair: ['Lobby seat ready.', 'Waiting room check.', 'Phone on quiet.'],
      plant: ['Reception plant OK.', 'Lobby reset done.', 'Front corner tidy.'],
      surface: ['Front desk clear.', 'Visitor card ready.', 'Reception queue checked.'],
    },
    runtimeLab: {
      computer: ['Trace window open.', 'Runtime screen clean.', 'One more trace.'],
      server: ['Runtime node OK.', 'Rack temperature normal.', 'Server hums clean.'],
      books: ['Spare cable found.', 'Lab cabinet OK.', 'Tool shelf reset.'],
      surface: ['Bench tools ready.', 'Lab bench clear.', 'Probe staged.'],
      tv: ['Run dashboard calm.', 'Control screens steady.', 'No red tiles.'],
    },
    smallMeeting: {
      chair: ['Seat for one.', 'Waiting on one person.', 'Phone note open.'],
      computer: ['Small-room screen ready.', 'Laptop shared.', 'Local notes open.'],
      whiteboard: ['Two bullets max.', 'Decision first.', 'Small board updated.'],
    },
    warRoom: {
      computer: ['War desk online.', 'Printer queue clear.', 'Incident pane open.'],
      server: ['War server stable.', 'Runtime node green.', 'No rack alert.'],
      surface: ['Podium ready.', 'Briefing point set.', 'War table staged.'],
      tv: ['Incident board steady.', 'Watch the spike.', 'Dashboard has no red.'],
    },
  };
  const messagesByKind: Record<ObservatoryAmbientInteractionKind, string[]> = {
    books: ['Looking up a note.', 'Found the reference.', 'Bookmark this.', 'Old docs still help.'],
    chair: ['Taking a seat.', 'Checking phone.', 'Short pause.', 'Scrolling notes.'],
    coffee: ['Coffee loop steady.', 'One more coffee.', 'Caffeine check.', 'Fresh pot soon.'],
    computer: ['Checking the queue.', 'Logs look quiet.', 'One more trace.', 'The run is clean.'],
    cup: ['Cup inventory fine.', 'Need a clean cup.', 'Tiny refill.', 'Pantry stock OK.'],
    fridge: ['Fridge check.', 'Cold storage OK.', 'Who labeled this?', 'Snack audit done.'],
    plant: [
      'Plant looks fine.',
      'Needs a little water.',
      'Green status good.',
      'Desk plant check.',
    ],
    server: ['Server hums clean.', 'Runtime node OK.', 'No heat spike.', 'Rack looks stable.'],
    surface: ['Clearing the desk.', 'Table is ready.', 'Leaving a note.', 'Staging the next task.'],
    tv: ['Dashboard is calm.', 'Screen looks normal.', 'Metric is steady.', 'Watching the board.'],
    water: ['Hydration check.', 'Water break.', 'Refill complete.', 'Cooler looks full.'],
    whiteboard: [
      'Sketching the plan.',
      'Moving the sticky.',
      'Risk goes here.',
      'Plan looks cleaner.',
    ],
  };

  return messagesByContextAndKind[context]?.[kind] ?? messagesByKind[kind];
}

function pickSpecificAmbientObjectMessages(objectText: string) {
  if (/globe/.test(objectText)) {
    return ['Route map checked.', 'Global view helps.', 'Spin once, decide.'];
  }

  if (/studio-screen/.test(objectText)) {
    return ['Studio feed ready.', 'Frame looks clean.', 'Preview monitor OK.'];
  }

  if (/podium/.test(objectText)) {
    return ['Briefing point ready.', 'Podium mic checked.', 'Lead with the risk.'];
  }

  if (/cart/.test(objectText)) {
    return ['Cart parked.', 'Supplies moved.', 'Pantry cart OK.'];
  }

  if (/phone/.test(objectText)) {
    return ['Desk phone idle.', 'No missed calls.', 'Line is clear.'];
  }

  return [];
}

function pickAmbientInteractionRoomSuffix(context: ObservatoryAmbientRoomContext) {
  const suffixes: Partial<Record<ObservatoryAmbientRoomContext, string>> = {
    commonWork: ' Work area.',
    executive: ' Exec room.',
    meeting: ' Meeting room.',
    pantry: ' Pantry.',
    planning: ' Planning room.',
    reception: ' Reception.',
    runtimeLab: ' Runtime lab.',
    smallMeeting: ' Small room.',
    warRoom: ' War room.',
  };

  return suffixes[context] ?? '';
}

function pickAmbientInteractionSpeechTone(
  object: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number]
): ObservatoryAgentVisualState['speechTone'] {
  const kind = classifyAmbientInteractionKind(object);

  if (kind === 'computer' || kind === 'tv') {
    return 'computer';
  }

  if (kind === 'server') {
    return 'runtime';
  }

  if (kind === 'whiteboard') {
    return 'planning';
  }

  if (kind === 'books' || kind === 'chair' || kind === 'surface') {
    return 'storage';
  }

  return 'pantry';
}

function pickAmbientInteractionObject(
  roomObjects: ObservatoryLayoutDocument['world']['maps'][number]['objects'],
  agentId: string,
  seed: number
) {
  const weightedObjects = roomObjects
    .filter((object) => isAmbientObjectRole(classifyObjectBehaviorRole(object.assetId)))
    .sort((left, right) => left.id.localeCompare(right.id))
    .flatMap((object) =>
      Array.from({ length: getAmbientInteractionObjectWeight(object) }, () => object)
    );

  return weightedObjects[
    (hashString(`${agentId}:${seed}`) + seed) % Math.max(weightedObjects.length, 1)
  ];
}

function getAmbientInteractionObjectWeight(
  object: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number]
) {
  const kind = classifyAmbientInteractionKind(object);

  if (kind === 'whiteboard') {
    return 5;
  }

  if (kind === 'computer' || kind === 'tv') {
    return 4;
  }

  if (kind === 'chair') {
    return 3;
  }

  if (kind === 'server' || kind === 'coffee' || kind === 'water') {
    return 2;
  }

  return 1;
}

function pickInteractionAction(
  object: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number] | undefined,
  behavior: NonNullable<
    ObservatoryLayoutDocument['world']['maps'][number]['agents'][number]['runtime']
  >['behavior'],
  seed: number
): ObservatoryAgentVisualState['action'] {
  const role = object ? classifyObjectBehaviorRole(object.assetId) : 'unknown';

  if (behavior === 'planning' || behavior === 'approval' || role === 'planning') {
    const planningActions: NonNullable<ObservatoryAgentVisualState['action']>[] = [
      'reading',
      'phone',
      'idle',
    ];
    return planningActions[seed % planningActions.length];
  }

  if (isWorkingBehavior(behavior) || role === 'computer' || role === 'runtime') {
    const workActions: NonNullable<ObservatoryAgentVisualState['action']>[] = [
      'sit',
      'phone',
      'reading',
    ];
    return workActions[seed % workActions.length];
  }

  if (role === 'seating') {
    const seatingActions: NonNullable<ObservatoryAgentVisualState['action']>[] = [
      'phone',
      'phone',
      'sit',
      'reading',
      'idle',
    ];
    return seatingActions[seed % seatingActions.length];
  }

  if (role === 'pantry') {
    const pantryActions: NonNullable<ObservatoryAgentVisualState['action']>[] = ['idle', 'phone'];
    return pantryActions[seed % pantryActions.length];
  }

  if (role === 'storage' || role === 'surface') {
    const inspectActions: NonNullable<ObservatoryAgentVisualState['action']>[] = [
      'reading',
      'idle',
    ];
    return inspectActions[seed % inspectActions.length];
  }

  return seed % 3 === 0 ? 'phone' : 'idle';
}

function classifyAmbientRoomContext(
  room: ObservatoryLayoutDocument['world']['maps'][number]['rooms'][number] | undefined
): ObservatoryAmbientRoomContext {
  const text = `${room?.id ?? ''} ${room?.name ?? ''} ${room?.kind ?? ''}`.toLowerCase();

  if (!room) {
    return 'generic';
  }

  if (/reception/.test(text)) {
    return 'reception';
  }

  if (/(pantry|coffee|kitchen)/.test(text)) {
    return 'pantry';
  }

  if (/(war room|war-|runtime war)/.test(text)) {
    return 'warRoom';
  }

  if (/(runtime lab|lab|ops|server)/.test(text)) {
    return 'runtimeLab';
  }

  if (/(executive)/.test(text)) {
    return 'executive';
  }

  if (/(planning|lounge)/.test(text)) {
    return 'planning';
  }

  if (/(small meeting|small-)/.test(text)) {
    return 'smallMeeting';
  }

  if (/(meeting|medium)/.test(text)) {
    return 'meeting';
  }

  if (/(common work|work area|workspace)/.test(text)) {
    return 'commonWork';
  }

  if (/(corridor)/.test(text)) {
    return 'corridor';
  }

  if (/(connector)/.test(text)) {
    return 'connector';
  }

  return 'generic';
}

function classifyAmbientInteractionKind(
  object: ObservatoryLayoutDocument['world']['maps'][number]['objects'][number]
): ObservatoryAmbientInteractionKind {
  const text = `${object.id} ${object.assetId}`.toLowerCase();

  if (/(chair|sofa|seat|bench)/.test(text)) {
    return 'chair';
  }

  if (/(whiteboard|chalkboard|planning|bulletin|chart|wall-map|project-board)/.test(text)) {
    return 'whiteboard';
  }

  if (/(water-cooler|water|cooler)/.test(text)) {
    return 'water';
  }

  if (/(coffee|espresso|tea)/.test(text)) {
    return 'coffee';
  }

  if (/(cup|mug|condiment|jar)/.test(text)) {
    return 'cup';
  }

  if (/(fridge|refrigerator)/.test(text)) {
    return 'fridge';
  }

  if (/(server-rack|runtime-server|server|rack)/.test(text)) {
    return 'server';
  }

  if (/(tv|television|projector|wall-monitor|screen|dashboard|briefing-display)/.test(text)) {
    return 'tv';
  }

  if (
    /(workstation|workbench|computer|laptop|monitor|terminal|keyboard|mouse|printer)/.test(text)
  ) {
    return 'computer';
  }

  if (/(bookshelf|bookcase|book|library|shelf)/.test(text)) {
    return 'books';
  }

  if (/(plant|potted)/.test(text)) {
    return 'plant';
  }

  return 'surface';
}

function isAmbientObjectRole(role: ObservatoryFurnitureBehaviorRole) {
  return (
    role === 'pantry' ||
    role === 'planning' ||
    role === 'computer' ||
    role === 'runtime' ||
    role === 'seating' ||
    role === 'storage' ||
    role === 'surface'
  );
}

function pickAmbientDirection(seed: number): ObservatoryAgentVisualState['direction'] {
  const directions: NonNullable<ObservatoryAgentVisualState['direction']>[] = [
    'down',
    'right',
    'up',
    'left',
  ];
  return directions[seed % directions.length];
}

function pickDirectionBetweenPoints(
  from: { x: number; y: number },
  to: { x: number; y: number }
): ObservatoryAgentVisualState['direction'] {
  const deltaX = to.x - from.x;
  const deltaY = to.y - from.y;

  if (Math.abs(deltaX) >= Math.abs(deltaY)) {
    return deltaX >= 0 ? 'right' : 'left';
  }

  return deltaY >= 0 ? 'down' : 'up';
}
