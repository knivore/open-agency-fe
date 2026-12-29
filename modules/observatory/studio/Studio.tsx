'use client';
import { useMemo, useState } from 'react';
import type {
  ObservatoryLayoutDocument as Layout,
  ObservatoryMap as Floor,
  ObservatoryRoom as Room,
  ObservatoryObject as Piece,
} from '../engine/world/layoutTypes';
import type { ObservatoryLayoutEditResult } from '../engine/world/layoutEditing';
import type { AssetIndex } from '../engine/world/setupCapture';
import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import { inspectBuilding } from './inspect';
import { readShelf, emptyShelf, saveShelf } from './history';
import { Picker, type Model } from './ui';
import { Review } from './Review';
import { Designer } from './Designer';
import { Rooms, Versions } from './Collections';
import { Day } from './Day';

import styles from './studio.module.css';
const tabs = ['Playtest', 'Designer', 'Rooms', 'History', 'Workday'] as const;
export type StudioTab = (typeof tabs)[number];
type Props = {
  initialTab?: StudioTab;
  layout: Layout;
  map: Floor;
  room?: Room;
  assets: AssetIndex;
  setups: FurnitureSetup[];
  current?: FurnitureSetup;
  pieces: Piece[];
  storageKey?: string;
  disabled?: boolean;
  onEdit: (change: ObservatoryLayoutEditResult) => void;
  onLocate?: (id: string, objectId?: string, roomId?: string) => void;
  close: () => void;
  saveEntry: (s: FurnitureSetup) => void;
};

export default function Studio(props: Props) {
  return <Session key={props.layout.world.id} {...props} />;
}
function Session({
  initialTab,
  layout,
  map,
  room,
  assets,
  setups,
  current,
  pieces,
  storageKey,
  disabled,
  onEdit,
  onLocate,
  close,
  saveEntry,
}: Props) {
  const [tab, setTab] = useState<StudioTab>(initialTab ?? tabs[0]);
  const [floorId, setFloor] = useState(map.id);
  const source = layout;
  const report = useMemo(() => inspectBuilding(source, assets), [source, assets]);
  const index = Math.max(
    0,
    report.floors.findIndex((f) => f.map.id === floorId)
  );
  const active = report.floors[index].map;
  const key = storageKey && storageKey + ':studio:v1:' + layout.world.id;
  const [data, setData] = useState(() => {
    try {
      return { shelf: key ? readShelf(localStorage, key, assets) : emptyShelf(), error: '' };
    } catch {
      return {
        shelf: emptyShelf(),
        error: 'Browser storage could not be read. Saving is disabled to protect existing entries.',
      };
    }
  });
  const model: Model = {
    assets,
    report,
    index,
    roomId: room?.id,
    shelf: data.shelf,
    save:
      key && !data.error && !disabled
        ? (next) => setData({ shelf: saveShelf(localStorage, key, data.shelf, next), error: '' })
        : undefined,
    apply:
      source === layout && !disabled
        ? (next, message) => {
            onEdit({ layout: next, message, changed: true, issues: [] });
            close();
          }
        : undefined,
    locate:
      source === layout && onLocate
        ? (objectId, roomId) => {
            close();
            onLocate(active.id, objectId, roomId);
          }
        : undefined,
  };
  return (
    <div className={styles.studio}>
      <nav className={styles.tabs} aria-label="Building tools">
        {tabs.map((t) => (
          <button type="button" key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      <div className={styles.line}>
        {tab !== 'Designer' && tab !== 'History' && (
          <Picker
            title="Level"
            value={active.id}
            options={report.floors.map((f) => [
              f.map.id,
              f.map.name + (tab === 'Playtest' ? ' · ' + f.issues.length + ' issues' : ''),
            ])}
            onChange={setFloor}
          />
        )}
        {!model.save && (
          <small>{data.error || 'Sign in and enable browser storage to save designs.'}</small>
        )}
      </div>
      <div
        key={
          tab === 'Workday'
            ? 'day' + (source === layout ? 'draft' : source.world.maps[0].id)
            : active.id
        }
      >
        {tab === 'Playtest' ? (
          <Review {...model} />
        ) : tab === 'Designer' ? (
          <Designer {...model} {...{ current, setups, pieces, saveEntry }} />
        ) : tab === 'Rooms' ? (
          <Rooms {...model} />
        ) : tab === 'History' ? (
          source === layout ? (
            <Versions {...model} />
          ) : (
            <p>Choose Current draft to view building history.</p>
          )
        ) : (
          <Day {...model} />
        )}
      </div>
    </div>
  );
}
