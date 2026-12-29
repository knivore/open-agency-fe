import { useState } from 'react';
import { DoorOpen, LocateFixed } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { SetupPreview } from '../components/SetupPreview';
import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import { assetActions } from '../engine/assets/furnitureInteractions';
import type { ObservatoryAgentVisualState } from '../engine/rendering/agentVisualState';
import type {
  ObservatoryMap,
  ObservatoryObject,
  ObservatoryRoom,
} from '../engine/world/layoutTypes';
import styles from './SelectionDetails.module.css';

export type FurnitureContext = {
  states?: ObservatoryAgentVisualState[];
  settledTile?: (id: string) => { x: number; y: number } | undefined;
  tileSize?: number;
};

type Props = FurnitureContext & {
  floor: ObservatoryMap;
  object: ObservatoryObject;
  room?: ObservatoryRoom;
  parts: ObservatoryObject[];
  roomItems: ObservatoryObject[];
  assets: Map<string, ObservatoryAssetDefinition>;
  onAgent: (id: string) => void;
  onRoom: (id: string) => void;
};

function Preview({ object, room, parts, roomItems, assets, tileSize }: Props) {
  // Start with the complete desk. Selecting an individual prop still isolates it.
  const [view, setView] = useState(
    parts.length > 1 && !object.runtime?.targetObjectId ? 'Linked' : 'Item'
  );
  const options = ['Item'];
  if (parts.length > 1) options.push('Linked');
  if (room && roomItems.length > 1) options.push('Room');
  const mode = options.includes(view) ? view : 'Item';
  return (
    <div className={styles.preview}>
      <SetupPreview
        tile={tileSize}
        assets={assets}
        parts={mode === 'Linked' ? parts : mode === 'Room' ? roomItems : [object]}
        highlight={mode === 'Item' ? undefined : object.id}
        room={mode === 'Room' ? room?.bounds : undefined}
        large
      />
      {options.length > 1 && (
        <div role="group" aria-label="Preview scope" className={styles.scope}>
          {options.map((option) => (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              key={option}
              aria-pressed={mode === option}
              onClick={() => setView(option)}
            >
              {option}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function visitors({ floor, object, states = [], settledTile }: Props) {
  return states.flatMap((state) => {
    const slot = state.visit?.interaction;
    // A table can have several occupants. A chair or prop only has its own
    // visitor, even when several share the same parent table.
    if (![state.targetObjectId, slot?.seatId, slot?.propId, slot?.objectId].includes(object.id))
      return [];
    const agent = state.entry ?? floor.agents.find((a) => a.id === state.agentId);
    if (!agent) return [];
    // Reservations start before the walk. Report physical use only once
    // the renderer confirms arrival at the actual contact tile.
    const point = slot?.point ?? state.targetPoint;
    const at = settledTile?.(state.agentId);
    const arrived = point && at && point.x === at.x && point.y === at.y;
    const status = !point || !settledTile ? 'Reserved' : arrived ? 'In use' : 'On the way';
    const activity = arrived && slot?.furniture?.label;
    return [{ agent, status, activity }];
  });
}

export function FurnitureDetails(props: Props) {
  const { object, assets, floor, room, onAgent, onRoom } = props;
  const asset = assets.get(object.assetId);
  const target = object.runtime?.targetObjectId ?? object.id;
  const assigned = floor.agents.find((a) => a.runtime?.targetObjectId === target);
  const live = visitors(props);
  const actions = asset ? assetActions(asset, object.runtime?.role) : [];
  const inactive = !live.length && !assigned && actions.length > 0 && props.states;
  const size = object.size;
  return (
    <>
      {asset && <Preview key={object.id} {...props} />}
      <p className={styles.position}>
        <span>
          Tile {object.position.x}, {object.position.y}
        </span>
        {size && (
          <span>
            {size.width} × {size.height} tiles
          </span>
        )}
        {inactive && <strong>Idle</strong>}
      </p>
      {object.runtime?.description && <p>{object.runtime.description}</p>}
      {actions.length > 0 && (
        <p>
          <strong>Agent activities</strong> · {actions.map((a) => a.label).join(' · ')}
        </p>
      )}
      {live.map(({ agent, status, activity }) => (
        <div key={agent.id} className={styles.actions}>
          <p role="status">
            <strong>{status}</strong>
            {activity ? ' · ' + activity : ''}
          </p>
          <Button type="button" size="sm" onClick={() => onAgent(agent.id)}>
            <LocateFixed aria-hidden /> Follow {agent.name}
          </Button>
        </div>
      ))}
      <div className={styles.actions}>
        {assigned && !live.some(({ agent }) => agent.id === assigned.id) && (
          <>
            <p>Assigned to {assigned.name}</p>
            <Button type="button" size="sm" onClick={() => onAgent(assigned.id)}>
              <LocateFixed aria-hidden /> Follow {assigned.name}
            </Button>
          </>
        )}
        {room && (
          <Button type="button" size="sm" variant="outline" onClick={() => onRoom(room.id)}>
            <DoorOpen aria-hidden /> View room
          </Button>
        )}
      </div>
    </>
  );
}
