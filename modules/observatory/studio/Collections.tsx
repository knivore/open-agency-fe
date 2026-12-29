import { useState } from 'react';
import { Input } from '@/components/library/shadcn/input';
import { SetupPreview } from '../components/SetupPreview';
import { message, Picker, Plan, type Model } from './ui';
import { applyRoom, captureRoom } from './rooms';
import { changes, checkpoint, restore } from './history';
import { inspectBuilding } from './inspect';
import styles from './studio.module.css';

function Remove({ run }: { run: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <button type="button" onClick={() => (confirm ? run() : setConfirm(true))}>
      {confirm ? 'Confirm removal' : 'Remove'}
    </button>
  );
}
export function Rooms({ report, index, assets, shelf, save, apply, roomId }: Model) {
  const { map } = report.floors[index];
  const [target, setTarget] = useState(roomId ?? '');
  const room = map.rooms.find((r) => r.id === target) ?? map.rooms[0];
  const [name, setName] = useState(''),
    [collection, setCollection] = useState('My rooms');
  const [id, setId] = useState(''),
    [filter, setFilter] = useState(''),
    [error, setError] = useState('');
  const [preview, setPreview] = useState<{ before: typeof report; after: typeof report }>();
  const after = preview?.before === report ? preview.after : undefined;
  const entries = shelf.rooms.filter((t) => !filter || t.collection === filter);
  const selected = entries.find((s) => s.setup.id === id) ?? entries[0];
  function run(fn: () => void) {
    setError('');
    setPreview(undefined);
    try {
      fn();
    } catch (e) {
      setError(message(e));
    }
  }
  if (!room) return <p>Add a room to begin.</p>;
  const contents = map.objects.filter((o) => o.roomId === room.id);
  return (
    <div className={styles.stack}>
      <div className={styles.split}>
        <section className={styles.stack}>
          <Picker
            title="Room on this floor"
            value={room.id}
            options={map.rooms.map((r) => [r.id, r.name])}
            onChange={(id) => run(() => setTarget(id))}
          />
          <SetupPreview
            large
            parts={contents}
            room={room.bounds}
            tile={report.tile}
            assets={assets}
          />
          <p>
            {contents.length} pieces · {room.bounds.width} × {room.bounds.height} tiles. Templates
            keep relative positions and links. Walls, agents and assignments stay here.
          </p>
          <div className={styles.line}>
            <label>
              Template name
              <Input maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Collection
              <Input
                maxLength={40}
                value={collection}
                onChange={(e) => setCollection(e.target.value)}
              />
            </label>
          </div>
          <button
            type="button"
            disabled={!save || !contents.length || !name.trim()}
            onClick={() =>
              run(() => {
                const entry = captureRoom(map, room, assets, report.tile, collection, name);
                save?.({ ...shelf, rooms: [entry, ...shelf.rooms] });
                setFilter(entry.collection);
                setId(entry.setup.id);
                setName('');
              })
            }
          >
            Save room
          </button>
        </section>
        <section className={styles.stack}>
          <Picker
            title="Room collection"
            value={filter}
            onChange={(id) => run(() => setFilter(id))}
            options={[
              ['', 'All rooms'],
              ...[...new Set(shelf.rooms.map((s) => s.collection))].map((s): [string, string] => [
                s,
                s,
              ]),
            ]}
          />
          {selected ? (
            <>
              <Picker
                title="Saved room"
                value={selected.setup.id}
                options={entries.map((s) => [
                  s.setup.id,
                  s.setup.label + ' · ' + s.width + ' × ' + s.height,
                ])}
                onChange={(id) => run(() => setId(id))}
              />
              <SetupPreview
                parts={selected.setup.parts}
                tile={selected.setup.tileSize}
                assets={assets}
                large
              />
              <p>
                {selected.collection} · {selected.setup.parts.length} parts. Choose an empty
                destination to check doorways and walking paths.
              </p>
              <div className={styles.line}>
                <button
                  type="button"
                  disabled={!apply || !!contents.length}
                  onClick={() =>
                    run(() =>
                      setPreview({
                        before: report,
                        after: applyRoom(report, index, room.id, selected, assets),
                      })
                    )
                  }
                >
                  Preview placement
                </button>
                {save && (
                  <Remove
                    key={selected.setup.id}
                    run={() =>
                      run(() => {
                        save({ ...shelf, rooms: shelf.rooms.filter((s) => s !== selected) });
                        setFilter('');
                      })
                    }
                  />
                )}
              </div>
            </>
          ) : (
            <p>Save a furnished room to start your collection on this device.</p>
          )}
        </section>
      </div>
      {after && (
        <>
          <Plan assets={assets} tile={after.tile} map={after.floors[index].map} roomId={room.id} />
          <button
            type="button"
            disabled={!apply}
            className={styles.action}
            onClick={() => apply?.(after.layout, 'Applied room template. Undo to revert.')}
          >
            Apply room to draft
          </button>
        </>
      )}
      {error && (
        <p role="alert" className={styles.notice}>
          {error}
        </p>
      )}
    </div>
  );
}
export function Versions({ report, shelf, save, apply, assets }: Model) {
  const [name, setName] = useState(''),
    [id, setId] = useState(''),
    [level, setLevel] = useState('');
  const [error, setError] = useState('');
  const [compare, setCompare] = useState<{ before: typeof report; after: typeof report }>();
  const version = shelf.versions.find((v) => v.id === id) ?? shelf.versions[0];
  const after = compare?.before === report ? compare.after : undefined;
  const diffs = after ? changes(report.layout, after.layout) : [],
    change = diffs.find((d) => d.id === level) ?? diffs[0];
  function run(fn: () => void) {
    setError('');
    setCompare(undefined);
    setLevel('');
    try {
      fn();
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <div className={styles.stack}>
      <div className={styles.line}>
        <label>
          Checkpoint name
          <Input maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button
          type="button"
          className={styles.action}
          disabled={!save || !name.trim()}
          onClick={() =>
            run(() => {
              const entry = checkpoint(report.layout, name);
              save?.({ ...shelf, versions: [entry, ...shelf.versions] });
              setId(entry.id);
              setName('');
            })
          }
        >
          Save checkpoint
        </button>
      </div>
      <small>
        {shelf.versions.length} of 12 saved in this browser for this building. Restoring replaces
        the draft including rooms, furniture and home assignments. Use Undo to revert.
      </small>
      {version && (
        <div className={styles.line}>
          <Picker
            title="Checkpoint"
            value={version.id}
            onChange={(id) => run(() => setId(id))}
            options={shelf.versions.map((v) => [
              v.id,
              v.name + ' · ' + new Date(v.at).toLocaleString(),
            ])}
          />
          <button
            type="button"
            onClick={() =>
              run(() =>
                setCompare({
                  before: report,
                  after: inspectBuilding(restore(report.layout, version, assets), assets),
                })
              )
            }
          >
            Compare
          </button>
          {save && (
            <Remove
              key={version.id}
              run={() =>
                run(() => save({ ...shelf, versions: shelf.versions.filter((v) => v !== version) }))
              }
            />
          )}
        </div>
      )}
      {change && after && (
        <>
          <Picker
            title="Compare levels"
            value={change.id}
            onChange={setLevel}
            options={diffs.map((d) => [
              d.id,
              (d.to?.name ?? d.from!.name) +
                ' · ' +
                (!d.to
                  ? 'Removed'
                  : !d.from
                    ? 'Added'
                    : d.architecture
                      ? 'Layout or roster changed'
                      : 'Layout unchanged'),
            ])}
          />
          <p>
            Furniture · {change.added} added · {change.removed} removed · {change.changed} modified
          </p>
          <div className={styles.pair}>
            {[change.from, change.to].map((m, n) => (
              <figure key={n}>
                <figcaption>{n ? 'Checkpoint' : 'Current draft'}</figcaption>
                {m ? (
                  <Plan map={m} assets={assets} tile={n ? after.tile : report.tile} />
                ) : (
                  <p>Level absent</p>
                )}
              </figure>
            ))}
          </div>
          <p className={styles.notice}>
            Restoring all {after.floors.length} active levels would leave{' '}
            {after.floors.reduce((n, f) => n + f.issues.length, 0)} checks to review.
          </p>
          <button
            type="button"
            className={styles.action}
            disabled={!apply}
            onClick={() => apply?.(after.layout, 'Restored checkpoint as a draft. Undo to revert.')}
          >
            Restore entire draft
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
