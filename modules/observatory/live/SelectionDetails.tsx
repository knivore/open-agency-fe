import { useRef, useState, type ReactNode } from 'react';
import {
  Armchair,
  IdCard,
  Bot,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  X,
} from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { ObservatoryAssetDefinition } from '../engine/assets/assetRegistry';
import { AgentDetails, StaffRecord, type AgentContext } from './AgentDetails';
import { FurnitureDetails, type FurnitureContext } from './FurnitureDetails';
import type {
  ObservatoryAgent,
  ObservatoryMap,
  ObservatoryObject,
  ObservatoryRoom,
} from '../engine/world/layoutTypes';
import { agentBrief } from './agentBrief';
import type { Person, Work } from './activity';
import styles from './SelectionDetails.module.css';

type Props = FurnitureContext & {
  hidden?: boolean;
  browse?: boolean;
  floor: ObservatoryMap;
  assets: Map<string, ObservatoryAssetDefinition>;
  object?: ObservatoryObject | null;
  room?: ObservatoryRoom;
  item?: Work;
  person?: Person;
  agent?: ObservatoryAgent;
  agentContext?: AgentContext;
  marker?: { x: number; y: number };
  stale?: boolean;
  location?: string;
  breakStatus?: string;
  travelling: boolean;
  onRoom: (id: string) => void;
  onAgent: (id: string) => void;
  onObject: (id: string) => void;
  onClose: () => void;
  children?: ReactNode;
};

export function Portrait({ asset }: { asset?: ObservatoryAssetDefinition }) {
  const columns = asset?.characterSheet?.columns;
  const width = asset?.source.frameWidth;
  const height = asset?.source.frameHeight;
  if (!asset || !columns || !width || !height) return <Bot aria-hidden />;
  const frame = asset.frame ?? 0;
  // The tall office sprite frames leave headroom for action animations.
  // Frame the face and shoulders on the ID, without sampling the next pose.
  const size = Math.min(height, width * 1.25);
  const top = Math.max(0, (height - width) / 2);
  return (
    <svg aria-hidden preserveAspectRatio="xMidYMid slice" viewBox={`0 0 ${size} ${size}`}>
      <svg x={(size - width) / 2} width={width} height={size} overflow="hidden">
        <image
          href={asset.source.uri}
          x={-(frame % columns) * width}
          y={-Math.floor(frame / columns) * height - top}
        />
      </svg>
    </svg>
  );
}

function itemLabel(object: ObservatoryObject, assets: Props['assets']) {
  return (
    assets.get(object.assetId)?.label.replace(/^Modern Office /i, '') ||
    object.assetId.split(':').at(-1)?.replaceAll('-', ' ') ||
    'Item'
  );
}

function ItemPicker({
  assets,
  items,
  object,
  linked,
  onObject,
}: Pick<Props, 'assets' | 'object' | 'onObject'> & {
  items: ObservatoryObject[];
  linked?: boolean;
}) {
  if (items.length <= (object ? 1 : 0)) return null;
  const index = items.findIndex((part) => part.id === object?.id);
  const step = (offset: number) =>
    onObject(items[(index + offset + items.length) % items.length].id);
  return (
    <div className={styles.picker}>
      {object && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Previous item"
          onClick={() => step(-1)}
        >
          <ChevronLeft />
        </Button>
      )}
      <NativeSelect
        aria-label={linked ? 'Inspect a linked item' : 'Inspect an item in this room'}
        value={object?.id ?? ''}
        onChange={(event) => onObject(event.currentTarget.value)}
      >
        {!object && (
          <option value="" disabled>
            Browse items ({items.length})
          </option>
        )}
        {items.map((part) => (
          <option key={part.id} value={part.id}>
            {itemLabel(part, assets)} · {part.position.x}, {part.position.y}
          </option>
        ))}
      </NativeSelect>
      {object && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Next item"
          onClick={() => step(1)}
        >
          <ChevronRight />
        </Button>
      )}
    </div>
  );
}

function Panel({
  title,
  subtitle,
  image,
  label,
  record,
  browse,
  onClose,
  children,
}: Pick<Props, 'onClose' | 'children' | 'browse'> & {
  title: string;
  subtitle?: string;
  image: ReactNode;
  label: string;
  record?: ReactNode;
}) {
  const [back, flip] = useState(false);
  const turn = useRef<HTMLButtonElement>(null);
  return (
    <section
      className={styles.panel}
      data-pass={!!record || undefined}
      data-selection=""
      data-browse={browse || undefined}
      aria-label="Selection details"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className={styles.heading}>
        {record && (
          <div className={styles.art} aria-hidden>
            {image}
          </div>
        )}
        <div aria-live="polite" aria-atomic="true">
          <h3>{title}</h3>
          {subtitle && <span className={styles.subtitle}>{subtitle}</span>}
          {record && <span className={styles.barcode} aria-hidden />}
        </div>
        {record && (
          <Button
            className={styles.turn}
            ref={turn}
            type="button"
            variant="ghost"
            aria-label={back ? 'Show activity for ' + title : 'Show staff record for ' + title}
            title={back ? 'Show activity' : 'Responsibilities and movement history'}
            onClick={() => flip(!back)}
          >
            {back ? <ChevronLeft /> : <ChevronRight />}
          </Button>
        )}
        <div className={styles.cap}>
          {record ? <IdCard aria-hidden /> : image || <Armchair aria-hidden />}
          <strong>{label}</strong>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close selection"
            data-close-selection=""
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        </div>
      </div>
      {/* Keep pending seating edits and the selected activity intact while the pass is turned. */}
      <div className={styles.content} hidden={back}>
        {children}
      </div>
      {back && (
        <>
          {record}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              flip(false);
              turn.current?.focus();
            }}
          >
            Back to activity
          </Button>
        </>
      )}
    </section>
  );
}

export function SelectionDetails({
  hidden,
  browse,
  floor,
  assets,
  object,
  room,
  item,
  person,
  agent,
  agentContext,
  states,
  settledTile,
  tileSize,
  marker,
  stale,
  location,
  breakStatus,
  travelling,
  onRoom,
  onObject,
  onAgent,
  onClose,
  children,
}: Props) {
  if (hidden) return null;
  const level = floor.name.split(' - ')[0];
  if (object) {
    const asset = assets.get(object.assetId);
    const container = floor.rooms.find((r) => r.id === object.roomId);
    // A monitor or keyboard belongs to the desk. A setup can span several desks,
    // so only the direct workstation link identifies the assigned agent.
    const target = object.runtime?.targetObjectId ?? object.id;
    const parts = floor.objects.filter(
      (o) => o.id === target || o.runtime?.targetObjectId === target
    );
    const roomItems = container ? floor.objects.filter((o) => o.roomId === container.id) : [];
    const linked = parts.length > 1;
    const choices = linked ? parts : roomItems;
    return (
      <Panel
        label="Office inventory"
        title={itemLabel(object, assets)}
        subtitle={[level, container?.name].filter(Boolean).join(' · ')}
        image={asset ? null : <Armchair aria-hidden />}
        onClose={onClose}
      >
        <FurnitureDetails
          floor={floor}
          object={object}
          assets={assets}
          parts={parts}
          room={container}
          roomItems={roomItems}
          states={states}
          settledTile={settledTile}
          tileSize={tileSize}
          onAgent={onAgent}
          onRoom={onRoom}
        />
        {choices.length > 1 && (
          <div className={styles.group}>
            <span>
              {linked ? 'Linked items' : 'In this room'} ({choices.length})
            </span>
            <ItemPicker
              assets={assets}
              object={object}
              items={choices}
              linked={linked}
              onObject={onObject}
            />
          </div>
        )}
      </Panel>
    );
  }
  if (person || item) {
    const review = item?.approval || item?.reviewId;
    const state = agent && states?.find((s) => s.agentId === agent.id);
    const brief =
      person &&
      agentBrief({
        person,
        floor,
        state,
        marker: state && marker,
        stale,
        item,
        travelling,
        location,
        breakStatus,
        settled: state && settledTile?.(state.agentId),
      });
    return (
      <Panel
        key={person?.id ?? item?.key}
        label={person ? 'Staff ID' : review ? 'Approval request' : 'Work monitor'}
        browse={browse}
        record={brief && <StaffRecord duties={brief.duties} visits={agentContext?.visits} open />}
        title={
          person
            ? person.name || person.id
            : item && item.title.length > 100
              ? review
                ? 'Approval request'
                : 'Run'
              : (item?.title ?? 'Run')
        }
        subtitle={person?.role ?? undefined}
        image={
          person ? (
            <Portrait asset={agent && assets.get(agent.assetId)} />
          ) : (
            <BriefcaseBusiness aria-hidden />
          )
        }
        onClose={onClose}
      >
        <AgentDetails
          agent={agent}
          person={person}
          item={item}
          floor={floor}
          travelling={travelling}
          brief={brief}
          onObject={onObject}
          context={agentContext}
          inlineRecord={!!browse}
        >
          {children}
        </AgentDetails>
      </Panel>
    );
  }
  if (room) {
    const objects = floor.objects.filter((o) => o.roomId === room.id);
    return (
      <Panel
        label="Room directory"
        title={room.name}
        subtitle={level}
        image={<DoorOpen aria-hidden />}
        onClose={onClose}
      >
        {room.runtime?.description && <p>{room.runtime.description}</p>}
        <ItemPicker assets={assets} items={objects} onObject={onObject} />
      </Panel>
    );
  }
  return null;
}
