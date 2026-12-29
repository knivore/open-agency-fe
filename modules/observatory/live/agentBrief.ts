import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';
import type { ObservatoryMap } from '../engine/world/layoutTypes';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';
import { pointInRoom } from '../engine/world/roomShape';
import type { Person, Work } from './activity';

type Observation = {
  floor: ObservatoryMap;
  state?: State;
  marker?: Point;
  settled?: Point;
  location?: string;
  stale?: boolean;
  breakStatus?: string;
  travelling: boolean;
  item?: Work;
  person: Person;
};

// Keep this projection display-only. Profiles can also contain instructions,
// tool configuration and private notes that never belong in the inspector.
function duties(person: Person) {
  const raw = person.config?.metadata?.responsibilities ?? person.metadata?.responsibilities;
  const lines = new Set<string>();
  for (const value of Array.isArray(raw) ? raw : [raw]) {
    if (typeof value === 'string' && value.trim()) lines.add(value.trim());
  }
  if (!lines.size) {
    const fallback = person.objective?.trim() || person.description?.trim();
    if (fallback && fallback !== person.role) lines.add(fallback);
  }
  return [...lines];
}

function reason(item: Work) {
  if (item.approval || item.reviewId || item.status === 'waiting for approval')
    return 'A decision is needed before work can continue.';
  switch (item.status) {
    case 'waiting for input':
      return 'The workflow needs input.';
    case 'waiting for event':
      return 'The workflow is waiting for an event.';
    case 'queued':
      return 'The run is queued to start.';
    case 'paused':
      return 'The workflow is paused.';
    case 'running':
      if (item.handoff && item.handoff.to === item.agentId)
        return item.handoff.completed ? 'Received a handoff' : 'Handoff requested';
      return item.origin ?? (item.step ? 'Assigned workflow step' : 'Assigned workflow');
    default:
      return item.origin;
  }
}

export function agentBrief({
  floor,
  state,
  marker,
  settled,
  location,
  stale,
  breakStatus,
  travelling,
  item,
  person,
}: Observation) {
  const slot = state?.visit?.interaction;
  const purpose = state?.visit?.purpose;
  const target = slot?.point ?? state?.targetPoint;
  const atTarget = target && settled && target.x === settled.x && target.y === settled.y;
  // A sprite's feet can shift toward the table once seated. A planned route or
  // a permanent desk alone is never evidence of arrival.
  const feet = settled ?? marker;
  const room = feet && floor.rooms.find((r) => pointInRoom(feet, r));
  const objectId = state?.targetObjectId || slot?.objectId;
  const roomId = floor.objects.find((o) => o.id === objectId)?.roomId ?? state?.targetRoomId;
  const destination =
    floor.rooms.find((r) => r.id === roomId) ??
    (target && floor.rooms.find((r) => pointInRoom(target, r)));
  const desk = purpose === 'desk' && !!objectId;
  const handoff = purpose === 'handoff' || purpose === 'remote';
  const activity = desk
    ? 'Workstation'
    : purpose === 'review'
      ? 'Review station'
      : handoff
        ? 'Handoff'
        : slot?.furniture?.label;
  const place = room && [floor.name.split(' - ')[0], room.name].join(' · ');
  const onBreak = purpose === 'break' || purpose === 'visit';
  const idle = handoff
    ? 'Handoff'
    : !atTarget && (travelling || (target && feet))
      ? 'On the move'
      : onBreak
        ? 'On break'
        : 'Idle';
  const status = stale ? 'Updates delayed' : item?.status || breakStatus || idle;
  const why = stale
    ? 'Waiting for fresh activity data.'
    : item
      ? reason(item)
      : handoff
        ? 'Coordinating a handoff'
        : onBreak || breakStatus
          ? 'No active work assigned'
          : undefined;
  const heading =
    target && !atTarget && purpose !== 'stairs' && !stale && !(item && onBreak)
      ? [destination?.name, activity].filter(Boolean).join(' · ')
      : undefined;
  const action =
    atTarget && !stale && !travelling && !item && desk
      ? 'At workstation'
      : atTarget && !stale && onBreak && !item
        ? activity
        : undefined;
  return {
    status,
    why,
    heading,
    action,
    place,
    duties: duties(person),
    location: !stale && (!item || (travelling && !onBreak)) ? location : undefined,
  };
}

export type AgentBrief = ReturnType<typeof agentBrief>;
