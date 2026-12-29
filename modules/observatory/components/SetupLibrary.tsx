'use client';
import { roomOutline } from '../engine/world/roomShape';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/library/shadcn/button';
import type { BuilderTool } from '../builder/BuilderTools';
import type { StudioTab } from '../studio/Studio';
import builder from '../app/BuilderToolbar.module.css';
import { useSession } from 'next-auth/react';
import dynamic from 'next/dynamic';
import {
  BookmarkPlus,
  Library,
  Download,
  Armchair,
  ArrowLeft,
  Plus,
  X,
  Trash2,
  History,
  ChevronRight,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/library/shadcn/dialog';
import { Input } from '@/components/library/shadcn/input';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  captureSetup,
  expandSelection,
  loadSetups,
  type AssetIndex,
} from '../engine/world/setupCapture';
import { officeSetups } from '../builder/Furniture';
import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import type {
  ObservatoryMap,
  ObservatoryLayoutDocument,
  ObservatoryObject,
  ObservatoryRoom,
} from '../engine/world/layoutTypes';
import type { ObservatoryLayoutEditResult } from '../engine/world/layoutEditing';
import type { ObservatoryPlacementRequest } from '../engine/world/placementPreview';
import { furnishRoom, type FurnishingDensity } from '../generation/furnishRoom';
import { passage } from '../engine/world/stairs';
import catalog from '../assets/furnitures/furniture-interactions.json';
import { FloorRedesign } from './FloorRedesign';
import { CampusPlanner } from './CampusPlanner';
import { BuildingOptimization } from './BuildingOptimization';
import { BuildingRedesign } from './BuildingRedesign';
import { SetupPreview } from './SetupPreview';
import styles from './SetupLibrary.module.css';

const Studio = dynamic(() => import('../studio/Studio'), { loading: () => <p>Checking floors…</p> });

function summarize(labels: string[]) {
  const totals = new Map<string, number>();
  for (const label of labels) totals.set(label, (totals.get(label) ?? 0) + 1);
  return [...totals]
    .map(([label, count]) => (count > 1 ? label + ' × ' + count : label))
    .join(' · ');
}

type Props = {
  tool?: BuilderTool;
  historyTarget?: HTMLElement | null;
  layout: ObservatoryLayoutDocument;
  map: ObservatoryMap;
  room?: ObservatoryRoom;
  selected?: ObservatoryObject;
  assets: AssetIndex;
  disabled?: boolean;
  onPlace?: (request: ObservatoryPlacementRequest) => void;
  onEdit: (result: ObservatoryLayoutEditResult) => void;
  onLocate?: (mapId: string, objectId?: string, roomId?: string) => void;
};
type Mode =
  | 'browse'
  | 'studio'
  | 'save'
  | 'plan'
  | 'floor'
  | 'building'
  | 'generate'
  | 'expand'
  | 'optimize'
  | 'campus';
const designTools = [
  ['plan', 'Furnish room'],
  ['floor', 'Redesign floor'],
  ['building', 'Redesign building'],
  ['generate', 'Generate building'],
  ['expand', 'Expand building'],
  ['optimize', 'Optimize building'],
  ['campus', 'Campus'],
] as const;
const actions = new Map(Object.entries(catalog.actions));
const contactNames: Record<string, string> = {
  cushion: 'On the cushion',
  adjacent: 'Beside the fixture',
  surface: 'At the table or desk',
  prop: 'At the linked surface',
  front: 'In front',
};
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Could not complete this action.';

export function SetupLibrary(props: Props) {
  return <FloorLibrary key={props.map.id} {...props} />;
}

function FloorLibrary(props: Props) {
  const [open, setOpen] = useState<Mode>();
  const [studioTab, setStudioTab] = useState<StudioTab>('Playtest');
  const { tool, historyTarget } = props;
  const launchStudio = (tab: StudioTab) => {
    setStudioTab(tab);
    setOpen('studio');
  };
  const [ids, setIds] = useState<string[]>([]);
  const { map, selected, disabled, layout } = props;
  useEffect(() => {
    if (disabled) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('review') !== 'usage') return;
    url.searchParams.delete('review');
    window.history.replaceState(window.history.state, '', url);
    // Defer until the editor has restored the local draft.
    queueMicrotask(() => setOpen('optimize'));
  }, [disabled]);
  const pieces = useMemo(() => expandSelection(map, ids), [map, ids]);
  const selectedGroup = selected ? expandSelection(map, [selected.id]) : [];
  const included = !!selected && pieces.includes(selected);
  const mixed = !!pieces.length && selected?.roomId !== pieces[0]?.roomId;
  return (
    <>
      {historyTarget &&
        createPortal(
          <Button
            size="sm"
            variant="ghost"
            title="Version history"
            aria-label="Version history"
            disabled={disabled}
            onClick={() => launchStudio('History')}
          >
            <History />
          </Button>,
          historyTarget
        )}
      {tool === 'design' && (
        <div className={builder.commands}>
          {designTools.map(([id, label]) => (
            <button key={id} type="button" disabled={disabled} onClick={() => setOpen(id)}>
              {label}
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      )}
      {(tool === 'test' || tool === 'furnish') && (
        <div className={builder.commands}>
          {(tool === 'test'
            ? ([
                ['Playtest', 'Check all floors'],
                ['Workday', 'Simulate workday'],
              ] as const)
            : ([
                ['Rooms', 'Room templates'],
                ['Designer', 'Setup designer'],
              ] as const)
          ).map(([tab, label]) => (
            <button key={tab} type="button" disabled={disabled} onClick={() => launchStudio(tab)}>
              {label}
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      )}
      {(!tool || tool === 'select' || tool === 'furnish') && (
        <section className={styles.launch}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen('browse')}
            className={styles.launchButton}
          >
            <Library size={17} />
            Setup library
          </button>
          {selected && (
            <button
              type="button"
              disabled={disabled || mixed}
              title={mixed ? 'Finish the current room first' : undefined}
              onClick={() =>
                setIds(
                  included
                    ? pieces.filter((o) => !selectedGroup.includes(o)).map((o) => o.id)
                    : [...ids, selected.id]
                )
              }
            >
              {included ? <X size={14} /> : <Plus size={14} />}
              {included ? 'Unpick' : 'Pick'} {selectedGroup.length > 1 ? 'setup' : 'piece'}
            </button>
          )}
          {pieces.length > 0 && (
            <div className={styles.basket}>
              <SetupPreview
                parts={pieces}
                assets={props.assets}
                tile={layout.world.grid.tileSize}
              />
              <div>
                <b>
                  {pieces.length} {pieces.length === 1 ? 'part' : 'parts'} picked
                </b>
                <p>Pick more on the canvas or save now.</p>
                <button type="button" onClick={() => setOpen('save')} disabled={disabled}>
                  <BookmarkPlus size={14} />
                  Save setup
                </button>
                <button type="button" onClick={() => setIds([])}>
                  Clear
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      <Dialog
        open={!!open}
        onOpenChange={(value) => {
          if (!value) setOpen(undefined);
        }}
      >
        {open && (
          <DialogContent className={styles.dialog} hideCloseButton>
            <SessionLibrary
              {...props}
              pieces={pieces}
              initial={open}
              studioTab={studioTab}
              close={() => setOpen(undefined)}
              done={() => setIds([])}
            />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
type LibraryProps = Props & {
  pieces: ObservatoryObject[];
  initial: Mode;
  studioTab: StudioTab;
  close: () => void;
  done: () => void;
};
function SessionLibrary(props: LibraryProps) {
  const { data, status } = useSession();
  if (status === 'loading') return <DialogTitle>Loading setups…</DialogTitle>;
  const owner = data?.user?.id;
  const storageKey = owner ? 'open-agency:observatory:setups:v1:' + owner : undefined;
  return <LibraryContent key={storageKey ?? 'guest'} {...props} storageKey={storageKey} />;
}
function LibraryContent({
  storageKey,
  map,
  assets,
  layout,
  room,
  pieces,
  initial,
  studioTab,
  onPlace,
  onLocate,
  onEdit,
  close,
  done,
  disabled,
}: LibraryProps & { storageKey?: string }) {
  const [mode, setMode] = useState(initial);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [selection, setSelection] = useState('');
  const [action, setAction] = useState('');
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [status, setStatus] = useState('');
  const [deleting, setDeleting] = useState('');
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState(
    room && !passage(room) ? room.id : map.rooms.find((r) => !passage(r))?.id
  );
  const [preview, setProposal] = useState<ReturnType<typeof furnishRoom>>();
  // A plan belongs to the exact draft that was inspected.
  const proposal =
    preview?.source === layout && preview.mapId === map.id && preview.roomId === target
      ? preview
      : undefined;
  const [library, setLibrary] = useState(() => {
    try {
      return {
        saved: loadSetups(storageKey ? localStorage.getItem(storageKey) : null, assets),
        error: '',
      };
    } catch {
      return { saved: [], error: 'Cannot read saved setups on this device.' };
    }
  });
  const setups = useMemo(() => [...library.saved, ...officeSetups], [library.saved]);
  const groups = [...new Set(setups.map((s) => s.group))];
  const matches = setups.filter(
    (s) =>
      (!group || s.group === group) &&
      [s.label, s.group, s.purpose, ...s.actions]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  );
  const current = matches.find((s) => s.id === selection) ?? matches[0];
  // Two chairs or appliances can share a verb but have separate targets.
  const intents =
    current?.parts.flatMap((part) => part.actionIds.map((id) => ({ id, part }))) ?? [];
  const options = intents.map(({ id, part }, index) => {
    const number = 1 + intents.slice(0, index).filter((v) => v.id === id).length;
    const label = actions.get(id)?.label;
    return {
      key: number === 1 ? id : id + '-' + number,
      part,
      id,
      label: number === 1 ? label : label + ' (' + number + ')',
    };
  });
  const chosen = options.find((o) => o.key === action) ?? options[0];
  const intent = chosen && actions.get(chosen.id);
  const displayPart = chosen?.part;
  const targetRoom = map.rooms.find((r) => r.id === target);
  const tile = layout.world.grid.tileSize;
  const proposed = proposal?.layout.world.maps.find((m) => m.id === map.id);
  function store(saved: FurnitureSetup[]) {
    if (!storageKey || library.error)
      throw Error('Sign in and enable browser storage to save setups.');
    localStorage.setItem(storageKey, JSON.stringify(saved));
    setLibrary({ saved, error: '' });
  }
  function saveEntry(entry: FurnitureSetup) {
    if (library.saved.some((s) => s.label.toLowerCase() === entry.label.toLowerCase()))
      throw Error('You already have a setup with this name.');
    store([entry, ...library.saved]);
    setGroup('Saved');
    setQuery('');
    setSelection(entry.id);
    setMode('browse');
    done();
    setStatus('Saved in this browser.');
  }
  function save() {
    try {
      const entry = captureSetup(pieces, assets, {
        id: 'saved:' + crypto.randomUUID(),
        group: 'Saved',
        label: name,
        purpose,
        tileSize: tile,
      });
      saveEntry(entry);
    } catch (error) {
      setStatus(message(error));
    }
  }
  async function download(items: FurnitureSetup[]) {
    setBusy(true);
    setStatus('Preparing artwork…');
    try {
      const { downloadSetupPack } = await import('../engine/world/setupPack');
      await downloadSetupPack(items, assets);
      setStatus(
        'Downloaded ' +
          items.length +
          ' setup' +
          (items.length === 1 ? '' : 's') +
          ' with artwork and actions.'
      );
    } catch (e) {
      setStatus(message(e));
    } finally {
      setBusy(false);
    }
  }
  const [style, setStyle] = useState('');
  const [variant, setVariant] = useState(0);
  const [operation, setOperation] = useState('add');
  const decorateOnly = operation === 'decorate';
  const redesign = operation === 'redesign' || decorateOnly;
  const [density, setDensity] = useState<FurnishingDensity>('balanced');
  const view = {
    assets,
    tile,
    outline: targetRoom ? roomOutline(targetRoom) : undefined,
    room: targetRoom?.bounds,
    large: true,
  };
  const movedIds = new Set(proposal?.moved.flatMap((m) => m.ids));
  const unchanged = map.objects.filter((o) => o.roomId === targetRoom?.id && !movedIds.has(o.id));
  function resetPlan() {
    setProposal(undefined);
    setVariant(0);
    setStatus('');
  }
  function plan() {
    if (!targetRoom) return;
    const result = furnishRoom(layout, map.id, targetRoom, setups, assets, 3, {
      style,
      variant,
      redesign: redesign && !decorateOnly,
      decorateOnly,
      density,
    });
    setVariant(variant + 1);
    setProposal(result);
    setStatus(result.message);
  }
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        {mode !== 'browse' && (
          <button
            aria-label="Back to library"
            type="button"
            onClick={() => {
              setMode('browse');
              setStatus('');
            }}
          >
            <ArrowLeft size={17} />
          </button>
        )}
        <div>
          <DialogTitle className={styles.title}>
            {mode === 'studio' ? 'Building studio' : mode === 'save'
              ? 'Save a setup'
              : mode === 'plan'
                ? 'Furnish a room'
                : mode === 'floor'
                  ? 'Redesign floor'
                  : mode === 'building'
                    ? 'Redesign building'
                    : mode === 'generate'
                      ? 'Generate building'
                      : mode === 'expand'
                        ? 'Expand building'
                        : mode === 'campus'
                          ? 'Campus'
                          : mode === 'optimize'
                            ? 'Optimize building'
                            : 'Setup library'}
          </DialogTitle>
          <DialogDescription className={styles.sub}>
            {mode === 'browse'
              ? map.name
              : mode === 'generate'
                ? 'Start from scratch. Your current draft stays intact until you choose to replace it.'
                : mode === 'save'
                  ? 'Keep these parts together for reuse on other floors.'
                  : 'Preview changes before applying them to your draft.'}
          </DialogDescription>
        </div>
        <DialogClose aria-label="Close library" className={styles.close}>
          <X size={18} />
        </DialogClose>
      </header>
      {mode === 'studio' ? (
        <Studio initialTab={initial === 'studio' ? studioTab : undefined} {...{layout, map, room, assets, setups, current, pieces, storageKey, disabled, onEdit, onLocate, close, saveEntry}} />
      ) : mode === 'save' ? (
        <section className={styles.form}>
          <SetupPreview parts={pieces} assets={assets} tile={tile} large />
          <b>
            {pieces.length} parts ·{' '}
            {map.rooms.find((r) => r.id === pieces[0]?.roomId)?.name ?? map.name}
          </b>
          <label>
            Setup name
            <Input
              value={name}
              maxLength={70}
              onChange={(e) => setName(e.target.value)}
              placeholder="Window reading nook"
            />
          </label>
          <label>
            Purpose (optional)
            <Input
              value={purpose}
              maxLength={160}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Read or take a tea break"
            />
          </label>
          <p>
            Saved for your account in this browser. Linked props and chairs are included
            automatically.
          </p>
          <button
            type="button"
            disabled={disabled || !name.trim() || !pieces.length}
            className={styles.primary}
            onClick={save}
          >
            Save to library
          </button>
        </section>
      ) : mode === 'campus' ? (
        <CampusPlanner {...{ layout, map, assets, setups, onEdit, disabled, close }} />
      ) : mode === 'optimize' ? (
        <BuildingOptimization {...{ layout, map, assets, setups, onEdit, disabled, close }} />
      ) : mode === 'building' || mode === 'generate' || mode === 'expand' ? (
        <BuildingRedesign
          generate={mode === 'generate'}
          expand={mode === 'expand'}
          {...{ layout, map, assets, setups, onEdit, disabled, close }}
        />
      ) : mode === 'floor' ? (
        <FloorRedesign {...{ layout, map, assets, setups, onEdit, disabled, close }} />
      ) : mode === 'plan' ? (
        <section className={redesign ? styles.form + ' ' + styles.redesign : styles.form}>
          <div className={styles.selectors}>
            <label>
              Plan
              <NativeSelect
                aria-label="Plan"
                value={operation}
                onChange={(e) => {
                  if (
                    e.target.value === 'floor' ||
                    e.target.value === 'building' ||
                    e.target.value === 'generate' ||
                    e.target.value === 'expand' ||
                    e.target.value === 'campus' ||
                    e.target.value === 'optimize'
                  )
                    setMode(e.target.value);
                  setOperation(
                    ['redesign', 'decorate'].includes(e.target.value) ? e.target.value : 'add'
                  );
                  resetPlan();
                }}
              >
                <option value="add">Add furniture</option>
                <option value="decorate">Decorate only</option>
                <option value="redesign">Redesign room</option>
                <option value="floor">Redesign floor</option>
                <option value="building">Redesign building</option>
                <option value="generate">Generate building</option>
                <option value="expand">Expand building</option>
                <option value="optimize">Optimize building</option>
                <option value="campus">Campus</option>
              </NativeSelect>
            </label>
            <label>
              Room
              <NativeSelect
                aria-label="Room"
                value={target ?? ''}
                onChange={(e) => {
                  setTarget(e.target.value);
                  resetPlan();
                }}
              >
                {map.rooms
                  .filter((r) => !passage(r))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </NativeSelect>
            </label>
            {!decorateOnly && (
              <label>
                Style
                <NativeSelect
                  aria-label="Style"
                  value={style}
                  onChange={(e) => {
                    setStyle(e.target.value);
                    resetPlan();
                  }}
                >
                  <option value="">Match room purpose</option>
                  {groups.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </NativeSelect>
              </label>
            )}
            {redesign && (
              <label>
                Density
                <NativeSelect
                  aria-label="Density"
                  value={density}
                  onChange={(e) => {
                    setDensity(e.target.value as FurnishingDensity);
                    resetPlan();
                  }}
                >
                  <option value="open">Open</option>
                  <option value="balanced">Balanced</option>
                  <option value="detailed">Detailed</option>
                </NativeSelect>
              </label>
            )}
          </div>
          {targetRoom && (
            <>
              {decorateOnly && (
                <p>
                  Add up to {{ open: 1, balanced: 2, detailed: 3 }[density]} matching decorations.
                  Keep every existing item and assigned seat in place.
                </p>
              )}
              {redesign && !decorateOnly && (
                <p>
                  Move furniture in groups and keep assigned desks and fixed appliances in place.
                  Add up to{' '}
                  {density === 'open'
                    ? 'one setup and one decoration'
                    : density === 'detailed'
                      ? 'three setups and three decorations'
                      : 'two setups and two decorations'}{' '}
                  where space allows.
                </p>
              )}
              <div className={redesign && proposal?.changed ? styles.compare : undefined}>
                {redesign && proposal?.changed && (
                  <figure>
                    <figcaption>Current room</figcaption>
                    <SetupPreview
                      {...view}
                      parts={map.objects.filter((o) => o.roomId === targetRoom.id)}
                      entrances={proposal.entrances}
                    />
                  </figure>
                )}
                <figure>
                  {redesign && proposal?.changed && <figcaption>Proposed layout</figcaption>}
                  <SetupPreview
                    {...view}
                    parts={(proposed ?? map).objects.filter((o) => o.roomId === targetRoom.id)}
                    existing={proposal?.changed ? unchanged : undefined}
                    entrances={proposal?.entrances}
                    routes={proposal?.routes}
                  />
                </figure>
              </div>
              {proposal?.changed ? (
                <div className={styles.plan} aria-live="polite">
                  <p className={styles.legend}>
                    {proposal.entrances.length > 0 && <span>Entrance</span>}
                    {proposal.routes.length > 0 && (
                      <span className={styles.path}>Walking path</span>
                    )}
                    {unchanged.length > 0 && (
                      <span className={styles.existing}>
                        {redesign ? 'Unchanged' : 'Existing furniture'}
                      </span>
                    )}
                  </p>
                  {redesign ? (
                    <dl className={styles.changes}>
                      {proposal.moved.length > 0 && (
                        <div>
                          <dt>Moved</dt>
                          <dd>{summarize(proposal.moved.map((m) => m.label))}</dd>
                        </div>
                      )}
                      {proposal.placed.length > 0 && (
                        <div>
                          <dt>Added</dt>
                          <dd>{summarize(proposal.placed.map((s) => s.label))}</dd>
                        </div>
                      )}
                      {proposal.accents.length > 0 && (
                        <div>
                          <dt>Decor</dt>
                          <dd>{summarize(proposal.accents)}</dd>
                        </div>
                      )}
                    </dl>
                  ) : (
                    <ul>
                      {proposal.placed.map((s, i) => (
                        <li key={i}>
                          <strong>{s.label}</strong> <small>{s.purpose}</small>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                !redesign && (
                  <p>
                    Keep existing furniture and add up to three setups that agents can reach.
                    Preview again for another arrangement.
                  </p>
                )
              )}
            </>
          )}
          <div className={styles.row}>
            <button type="button" disabled={!targetRoom} onClick={plan}>
              Preview arrangement
            </button>
            {proposal?.changed && (
              <button
                type="button"
                className={styles.primary}
                disabled={disabled}
                onClick={() => {
                  onEdit({
                    changed: true,
                    layout: proposal.layout,
                    issues: [],
                    message: decorateOnly
                      ? 'Decorated ' + targetRoom?.name + '.'
                      : redesign
                        ? 'Redesigned ' + targetRoom?.name + '.'
                        : 'Added ' +
                          proposal.placed.length +
                          (proposal.placed.length === 1 ? ' setup.' : ' setups.'),
                    selectedRoomId: target,
                  });
                  close();
                }}
              >
                Apply to draft
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          <div className={styles.tools}>
            <Input
              type="search"
              aria-label="Search setups"
              placeholder="Search furniture or actions"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setDeleting('');
              }}
            />
            <NativeSelect
              aria-label="Setup collection"
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                setDeleting('');
              }}
            >
              <option value="">All collections</option>
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </NativeSelect>
            <div className={builder.libraryLinks} role="group" aria-label="Design shortcuts">
              <button type="button" onClick={() => setMode('studio')}>
                Building studio
              </button>
              {designTools.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'plan') setStyle(group);
                    resetPlan();
                    setMode(id);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.body}>
            <div className={styles.list}>
              {matches.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  aria-pressed={s === current}
                  onClick={() => {
                    setSelection(s.id);
                    setAction('');
                    setStatus('');
                    setDeleting('');
                  }}
                >
                  <SetupPreview parts={s.parts} assets={assets} tile={s.tileSize} />
                  <span>{s.label}</span>
                  <small>
                    {s.width} × {s.height} · {s.group}
                  </small>
                </button>
              ))}
              {!current && <p>No matching setups. Try another action or collection.</p>}
            </div>
            {current && (
              <section className={styles.detail}>
                <SetupPreview
                  parts={current.parts}
                  assets={assets}
                  tile={current.tileSize}
                  large
                  highlight={displayPart?.id}
                />
                <div>
                  <h3>{current.label}</h3>
                  <p>{current.purpose}</p>
                </div>
                <small>
                  {current.width} × {current.height} tiles · {current.parts.length}{' '}
                  {current.parts.length === 1 ? 'part' : 'parts'}
                </small>
                {intent && (
                  <>
                    <label>
                      Interaction preview
                      <NativeSelect value={chosen.key} onChange={(e) => setAction(e.target.value)}>
                        {options.map(({ key, label }) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </NativeSelect>
                    </label>
                    <p className={styles.note}>
                      <Armchair size={16} />{' '}
                      <span>
                        {intent.message}
                        <br />
                        {contactNames[intent.contact]} · {intent.animation}
                      </span>
                    </p>
                  </>
                )}
                {onPlace && (
                  <button
                    type="button"
                    disabled={disabled}
                    className={styles.primary}
                    onClick={() => {
                      onPlace({ kind: 'setup', setup: current, label: current.label });
                      close();
                    }}
                  >
                    Place on canvas
                  </button>
                )}
                <button type="button" disabled={busy} onClick={() => download([current])}>
                  <Download size={15} />
                  Export setup
                </button>
                {current.group === 'Saved' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (deleting !== current.id) {
                        setDeleting(current.id);
                        return;
                      }
                      try {
                        const next = library.saved.filter((s) => s !== current);
                        store(next);
                        if (!next.length) setGroup('');
                        setDeleting('');
                        setStatus('Removed from this browser.');
                      } catch (e) {
                        setStatus(message(e));
                      }
                    }}
                  >
                    <Trash2 size={14} />
                    {deleting === current.id ? 'Confirm removal' : 'Remove saved setup'}
                  </button>
                )}
              </section>
            )}
          </div>
          <footer className={styles.footer}>
            <span>
              {matches.length} of {setups.length} setups
            </span>
            <button
              type="button"
              onClick={() => download(matches)}
              disabled={busy || !matches.length}
            >
              <Download size={14} />
              Export results
            </button>
          </footer>
        </>
      )}
      {(status || library.error) && (
        <div className={styles.feedback} role="status">
          {status || library.error}
        </div>
      )}
    </div>
  );
}
