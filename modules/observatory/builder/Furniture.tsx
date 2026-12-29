import { useEffect, useState } from 'react';
import { Armchair, Pin } from 'lucide-react';
import WorkspaceSearch from '@/components/app-shell/WorkspaceSearch';
import { NativeSelect } from '@/components/library/shadcn/select';
import { SetupPreview } from '../components/SetupPreview';
import {
  furnitureGroups,
  type FurnitureSetup,
} from '../engine/world/furnitureCombinations';
import type { AssetIndex } from '../engine/world/setupCapture';
import type { ObservatoryPlacementRequest } from '../engine/world/placementPreview';
import styles from '../app/BuilderToolbar.module.css';

const storageKey = 'open-agency:observatory:builder-tray:v1';
const defaults = [
  'oak-laptop-desk',
  'maple-task-desk',
  'waiting-sofa-and-flower-table',
  'reception-phone-desk',
  'white-dual-screen-desk',
  'visitor-sign-in-table',
].map((id) => 'combination:' + id);
export const officeSetups = furnitureGroups.flatMap((group) => group.options);
const featured = defaults.flatMap((id) =>
  officeSetups.filter((setup) => setup.id === id)
);
const office = [
  ...featured,
  ...officeSetups.filter((setup) => !featured.includes(setup)),
];
const initial = { visible: false, pins: [] as string[] };

export function useFurnitureTray(enabled: boolean) {
  const [preferences, setPreferences] = useState(initial);
  useEffect(() => {
    if (!enabled) return;
    try {
      const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if (typeof value?.visible === 'boolean' && Array.isArray(value.pins)) {
        const pins = [
          ...new Set<string>(
            value.pins.filter((id: unknown) => typeof id === 'string')
          ),
        ].slice(0, 6);
        queueMicrotask(() => setPreferences({ visible: value.visible, pins }));
      }
    } catch {
      /* Storage is optional. Private browsing can disable it. */
    }
  }, [enabled]);
  function save(next: typeof initial) {
    setPreferences(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Keep this session usable. */
    }
  }
  const { visible, pins } = preferences;
  const setups = office;
  return {
    visible,
    pins,
    setups,
    toggle: () => save({ ...preferences, visible: !visible }),
    pin: (id: string) => {
      const removing = pins.includes(id);
      save({
        visible: removing ? visible : true,
        pins: removing
          ? pins.filter((key) => key !== id)
          : [id, ...pins].slice(0, 6),
      });
    },
  };
}
export type Tray = ReturnType<typeof useFurnitureTray>;
type FurnitureProps = {
  tray: Tray;
  assets: AssetIndex;
  onPlace?: (request: ObservatoryPlacementRequest) => void;
  disabled?: boolean;
  activeId?: string;
  onReplace?: (setup: FurnitureSetup) => void;
};
function SetupButton({
  setup,
  compact,
  props,
}: {
  setup: FurnitureSetup;
  compact?: boolean;
  props: FurnitureProps;
}) {
  const { label, tileSize, parts } = setup;
  return (
    <button
      type="button"
      title={label + ' · ' + setup.width + ' × ' + setup.height}
      aria-label={(props.onReplace ? 'Replace with ' : 'Place ') + label}
      aria-pressed={props.activeId === setup.id}
      disabled={props.disabled || (!props.onPlace && !props.onReplace)}
      onClick={() =>
        props.onReplace
          ? props.onReplace(setup)
          : props.onPlace?.({ kind: 'setup', setup, label })
      }
    >
      <SetupPreview parts={parts} assets={props.assets} tile={tileSize} />
      {!compact && <span>{label}</span>}
    </button>
  );
}

export function QuickTray(props: FurnitureProps & { onBrowse: () => void }) {
  const { pins, setups } = props.tray;
  // Resolve IDs against this installation. A preference never supplies artwork or layout parts.
  const pinned = pins
    .map((id) => setups.find((s) => s.id === id))
    .filter((s) => !!s);
  const slots = Array.from(new Set([...pinned, ...office])).slice(0, 6);
  return (
    <div
      role="group"
      aria-label="Quick-access furniture"
      className={styles.tray}
    >
      {slots.map((setup) => (
        <SetupButton key={setup.id} setup={setup} props={props} compact />
      ))}
      <button
        type="button"
        aria-label="Browse furniture"
        title="Browse furniture"
        onClick={props.onBrowse}
      >
        <Armchair size={19} />
      </button>
    </div>
  );
}

export function SetupShelf(props: FurnitureProps) {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const [limit, setLimit] = useState(8);
  const { pins, pin, setups } = props.tray;
  const matches = setups.filter(
    (s) =>
      (!group || s.group === group) &&
      [s.label, s.group, s.purpose, ...s.actions]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  );
  return (
    <div className={styles.shelf}>
      <WorkspaceSearch
        label="Search setups"
        placeholder="Search setups"
        value={search}
        onChange={(v) => {
          setSearch(v);
          setLimit(8);
        }}
      />
      <NativeSelect
        aria-label="Setup collection"
        value={group}
        onChange={(event) => {
          setGroup(event.target.value);
          setLimit(8);
        }}
      >
        <option value="">All collections</option>
        {Array.from(new Set(setups.map((s) => s.group))).map((g) => (
          <option key={g}>{g}</option>
        ))}
      </NativeSelect>
      <div className={styles.cards}>
        {matches.slice(0, limit).map((setup) => {
          const pinned = pins.includes(setup.id);
          return (
            <div key={setup.id}>
              <SetupButton setup={setup} props={props} />
              <button
                type="button"
                className={styles.pin}
                aria-label={'Pin ' + setup.label}
                aria-pressed={pinned}
                title={
                  pinned
                    ? 'Unpin from tray'
                    : pins.length === 6
                      ? 'Pin in place of the oldest pin'
                      : 'Pin to quick tray'
                }
                onClick={() => pin(setup.id)}
              >
                <Pin size={13} />
              </button>
            </div>
          );
        })}
      </div>
      {!matches.length && (
        <p>
          No setups found.{' '}
          <button
            type="button"
            onClick={() => {
              setGroup('');
              setSearch('');
            }}
          >
            Clear filters
          </button>
        </p>
      )}
      {matches.length > limit && (
        <button type="button" onClick={() => setLimit(limit + 8)}>
          Show more ({matches.length - limit})
        </button>
      )}
    </div>
  );
}
