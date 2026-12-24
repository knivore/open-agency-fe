'use client';
import { useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  BookmarkPlus,
  Library,
  Download,
  Armchair,
  ArrowLeft,
  Plus,
  X,
  Trash2,
  LayoutGrid,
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
import { furnitureGroups, type FurnitureSetup } from '../engine/world/furnitureCombinations';
import type {
  ObservatoryMap,
  ObservatoryLayoutDocument,
  ObservatoryObject,
  ObservatoryRoom,
} from '../engine/world/layoutTypes';
import type { ObservatoryLayoutEditResult } from '../engine/world/layoutEditing';
import type { ObservatoryPlacementRequest } from '../engine/world/placementPreview';
import { furnishRoom, roomGroups } from '../generation/furnishRoom';
import { passage } from '../engine/world/stairs';
import catalog from '../assets/furnitures/furniture-interactions.json';
import { SetupPreview } from './SetupPreview';
import styles from './SetupLibrary.module.css';

type Props = {
  layout: ObservatoryLayoutDocument;
  map: ObservatoryMap;
  room?: ObservatoryRoom;
  selected?: ObservatoryObject;
  assets: AssetIndex;
  disabled?: boolean;
  onPlace?: (request: ObservatoryPlacementRequest) => void;
  onEdit: (result: ObservatoryLayoutEditResult) => void;
};
type Mode = 'browse' | 'save' | 'plan';
const office = furnitureGroups.flatMap((g) => g.options);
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
  const [ids, setIds] = useState<string[]>([]);
  const { map, selected, disabled, layout } = props;
  const pieces = useMemo(() => expandSelection(map, ids), [map, ids]);
  const selectedGroup = selected ? expandSelection(map, [selected.id]) : [];
  const included = !!selected && pieces.includes(selected);
  const mixed = !!pieces.length && selected?.roomId !== pieces[0]?.roomId;
  return (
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
          <SetupPreview parts={pieces} assets={props.assets} tile={layout.world.grid.tileSize} />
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
              close={() => setOpen(undefined)}
              done={() => setIds([])}
            />
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

type LibraryProps = Props & {
  pieces: ObservatoryObject[];
  initial: Mode;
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
  onPlace,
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
  const [proposal, setProposal] = useState<ReturnType<typeof furnishRoom>>();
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
  const setups = useMemo(() => [...library.saved, ...office], [library.saved]);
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
  function save() {
    try {
      if (library.saved.some((s) => s.label.toLowerCase() === name.trim().toLowerCase()))
        throw Error('You already have a setup with this name.');
      const entry = captureSetup(pieces, assets, {
        id: 'saved:' + crypto.randomUUID(),
        group: 'Saved',
        label: name,
        purpose,
        tileSize: tile,
      });
      store([entry, ...library.saved]);
      setGroup('Saved');
      setQuery('');
      setSelection(entry.id);
      setMode('browse');
      done();
      setStatus('Saved in this browser.');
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
  function plan() {
    if (!targetRoom) return;
    const preferences = style ? [style] : roomGroups(targetRoom);
    // Interleave collections so a workplace can get storage and a meeting
    // table as well as desks. Repeated previews cycle through the collection.
    const buckets = preferences.map((g) => setups.filter((s) => s.group === g));
    const choices = Array.from({ length: Math.max(...buckets.map((b) => b.length)) }, (_, n) =>
      buckets.flatMap((b) => (n < b.length ? [b[(n + variant) % b.length]] : []))
    ).flat();
    setVariant(variant + 1);
    const result = furnishRoom(layout, map.id, targetRoom, choices, assets);
    setProposal(result);
    setStatus(
      result.placed.length ? '' : 'No safe space for these setups. Try a different room or style.'
    );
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
            {mode === 'save'
              ? 'Save a setup'
              : mode === 'plan'
                ? 'Furnish a room'
                : 'Setup library'}
          </DialogTitle>
          <DialogDescription className={styles.sub}>
            {mode === 'browse'
              ? map.name
              : mode === 'save'
                ? 'Keep these parts together for reuse on other floors.'
                : 'Preview additions before changing your draft.'}
          </DialogDescription>
        </div>
        <DialogClose aria-label="Close library" className={styles.close}>
          <X size={18} />
        </DialogClose>
      </header>
      {mode === 'save' ? (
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
      ) : mode === 'plan' ? (
        <section className={styles.form}>
          <div className={styles.row}>
            <label>
              Room
              <NativeSelect
                aria-label="Room"
                value={target ?? ''}
                onChange={(e) => {
                  setTarget(e.target.value);
                  setVariant(0);
                  setProposal(undefined);
                  setStatus('');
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
            <label>
              Style
              <NativeSelect
                aria-label="Style"
                value={style}
                onChange={(e) => {
                  setStyle(e.target.value);
                  setVariant(0);
                  setProposal(undefined);
                  setStatus('');
                }}
              >
                <option value="">Match room purpose</option>
                {groups.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </NativeSelect>
            </label>
          </div>
          <p>
            Keep existing furniture and add up to three setups with clear walkways. Faded items are
            already in the room.
          </p>
          {targetRoom && proposed && proposal && proposal.placed.length > 0 && (
            <>
              <SetupPreview
                parts={proposed.objects.filter((o) => o.roomId === targetRoom.id)}
                assets={assets}
                tile={tile}
                room={targetRoom.bounds}
                existing={map.objects}
                large
              />
              <b>{proposal.placed.map((s) => s.label).join(' · ')}</b>
            </>
          )}
          <div className={styles.row}>
            <button type="button" disabled={!targetRoom} onClick={plan}>
              Preview arrangement
            </button>
            {proposal && proposal.placed.length > 0 && (
              <button
                type="button"
                className={styles.primary}
                disabled={disabled}
                onClick={() => {
                  onEdit({
                    changed: true,
                    layout: proposal.layout,
                    issues: [],
                    message: 'Added ' + proposal.placed.length + ' setups.',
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
            <button
              type="button"
              onClick={() => {
                setStyle(group);
                setMode('plan');
                setStatus('');
                setProposal(undefined);
              }}
            >
              <LayoutGrid size={15} />
              Furnish room
            </button>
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
