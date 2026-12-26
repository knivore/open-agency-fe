import { useId, useState } from 'react';
import { NativeSelect } from '@/components/library/shadcn/select';
import type { AssetIndex } from '../engine/world/setupCapture';
import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import type { ObservatoryLayoutDocument, ObservatoryMap } from '../engine/world/layoutTypes';
import type { ObservatoryLayoutEditResult } from '../engine/world/layoutEditing';
import { passage } from '../engine/world/stairs';
import type { FurnishingDensity } from '../generation/furnishRoom';
import { redesignFloor, type FloorProposal } from '../generation/redesignFloor';
import { SetupPreview } from './SetupPreview';
import styles from './SetupLibrary.module.css';

import type { BuildingLevel } from '../generation/redesignBuilding';
import type { ObservatoryGridPoint as Point } from '../engine/world/grid';

export type RedesignProps = {
  layout: ObservatoryLayoutDocument;
  map: ObservatoryMap;
  assets: AssetIndex;
  setups: FurnitureSetup[];
  disabled?: boolean;
  onEdit: (edit: ObservatoryLayoutEditResult) => void;
  close: () => void;
};

export function FloorRedesign({
  layout,
  map,
  assets,
  setups,
  onEdit,
  disabled,
  close,
}: RedesignProps) {
  const [density, setDensity] = useState<FurnishingDensity>('balanced');
  const [preview, setPreview] = useState<FloorProposal>();
  const [variant, setVariant] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const plan = preview?.source === layout && preview.mapId === map.id ? preview : undefined;

  const levels = layout.world.maps.length;
  const rooms = map.rooms.filter((r) => !passage(r));
  const changed = plan ? changedRooms(plan) : [];
  const tile = layout.world.grid.tileSize;
  async function previewFloor() {
    setBusy(true);
    setError('');
    // Let the progress label paint before scoring a large furnished floor.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    try {
      setPreview(redesignFloor(layout, map.id, setups, assets, density, variant));
      setVariant(variant + 1);
    } catch (e) {
      setPreview(undefined);
      setError(e instanceof Error ? e.message : 'Unable to preview this floor.');
    } finally {
      setBusy(false);
    }
  }
  function apply() {
    if (!plan || plan.layout === layout || busy || disabled) return;
    onEdit({
      changed: true,
      layout: plan.layout,
      issues: [],
      message:
        'Redesigned ' +
        changed.length +
        (changed.length === 1 ? ' room' : ' rooms') +
        ' on ' +
        map.name +
        '.',
    });
    close();
  }
  return (
    <section className={styles.form + ' ' + styles.redesign} aria-busy={busy}>
      <div className={styles.floorControls}>
        <div>
          <b>{map.name}</b>
          <p>
            {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'} ·{' '}
            {levels === 1 ? 'Single level' : levels + ' levels'} · Room-specific furniture
          </p>
        </div>
        <label>
          Density
          <NativeSelect
            aria-label="Density"
            value={density}
            disabled={busy}
            onChange={(e) => {
              setDensity(e.target.value as FurnishingDensity);
              setPreview(undefined);
              setVariant(0);
              setError('');
            }}
          >
            <option value="open">Open</option>
            <option value="balanced">Balanced</option>
            <option value="detailed">Detailed</option>
          </NativeSelect>
        </label>
      </div>
      {plan?.network ? (
        <FloorComparison
          key={variant}
          plan={{ ...plan, network: plan.network }}
          assets={assets}
          tile={tile}
          levels={levels}
        />
      ) : (
        <p>
          Rearrange linked furniture and add matching decor. Assigned desks and corridors stay in
          place. The preview checks walking routes
          {levels > 1 ? ' and stairs on every level' : ''}.
        </p>
      )}
      {(error || plan?.message) && (
        <p role="status" className={styles.feedback}>
          {error || plan?.message}
        </p>
      )}
      <div className={styles.row}>
        <button type="button" disabled={busy || !rooms.length} onClick={previewFloor}>
          {busy ? 'Checking routes…' : 'Preview arrangement'}
        </button>
        {plan && plan.layout !== layout && (
          <button
            type="button"
            disabled={disabled || busy}
            className={styles.primary}
            onClick={apply}
          >
            Apply to draft
          </button>
        )}
      </div>
    </section>
  );
}

export function changedRooms(level: Pick<BuildingLevel, 'changes'>) {
  return level.changes.filter(
    (c) => c.added.length || c.moved.length || c.decor.length || c.previousName
  );
}

export function FloorComparison({
  plan,
  assets,
  tile,
  levels,
  walk,
  generated = false,
}: {
  plan: BuildingLevel;
  assets: AssetIndex;
  tile: number;
  levels: number;
  walk?: Point[];
  generated?: boolean;
}) {
  const [focus, setFocus] = useState<string>();
  const reportId = useId();
  const changed = changedRooms(plan);
  const rooms = plan.changes;
  // On a traced walk show only the endpoints that belong to this floor.
  const entrances = walk
    ? plan.network.entrances.filter((p) =>
        [walk[0], walk.at(-1)].some((end) => end?.x === p.x && end.y === p.y)
      )
    : plan.network.entrances;
  return (
    <>
      <div
        className={
          styles.compare + ' ' + styles.floorCompare + (generated ? ' ' + styles.generated : '')
        }
      >
        {[plan.before, plan.after].map((floor, i) =>
          generated && !i ? null : (
            <figure key={i}>
              <figcaption>
                {generated
                  ? floor.rooms
                      .filter(passage)
                      .map((r) => r.name)
                      .join(' · ')
                  : i
                    ? 'Proposed floor'
                    : 'Current floor'}
              </figcaption>
              <SetupPreview
                assets={assets}
                tile={tile}
                large
                floor={floor}
                focusedRoom={focus}
                room={{ x: 0, y: 0, ...floor.size }}
                parts={floor.objects}
                routes={i ? (walk ? (walk.length ? [walk] : []) : plan.network.routes) : undefined}
                entrances={i ? entrances : undefined}
              />
            </figure>
          )
        )}
      </div>
      <p className={styles.legend}>
        {entrances.length > 0 && <span>Entrance</span>}
        {(walk ? walk.length > 0 : plan.network.routes.length > 0) && (
          <span className={styles.path}>Walking path</span>
        )}
        {plan.after.rooms.some(passage) && <span className={styles.corridor}>Passage</span>}
        {plan.after.stairs?.map((s) => (
          <span key={s.destination} className={styles.flight}>
            Stairs {s.step === 1 ? 'up' : 'down'} to level {s.level}
          </span>
        ))}
      </p>
      <div aria-live="polite">
        <b>
          {generated
            ? rooms.length + ' rooms furnished'
            : changed.length + ' of ' + rooms.length + ' rooms changed'}
        </b>
        <span className={styles.reachable}>
          {' '}
          · {levels > 1 ? 'All levels connected' : 'All rooms connected'}
        </span>
        <div className={styles.roomReport}>
          {plan.changes.map((c) => {
            const next = plan.after.rooms.find((r) => r.id === c.id);
            const before = plan.before.rooms.find((r) => r.id === c.id);
            const resized =
              next &&
              before &&
              (next.bounds.width !== before.bounds.width ||
                next.bounds.height !== before.bounds.height);
            const room = generated || resized ? next : undefined;
            const summary = [
              c.moved.length && c.moved.length + ' moved',
              c.added.length && c.added.length + ' added',
              c.decor.length &&
                c.decor.length + (c.decor.length === 1 ? ' decoration' : ' decorations'),
            ]
              .filter(Boolean)
              .join(' · ');
            if (!summary)
              return (
                <div key={c.id}>
                  <strong>{c.name}</strong>
                  <small>Unchanged</small>
                </div>
              );
            return (
              <details
                key={c.id}
                name={reportId}
                onToggle={(event) => {
                  const open = event.currentTarget.open;
                  setFocus((current) => (open ? c.id : current === c.id ? undefined : current));
                }}
              >
                <summary>
                  <strong>
                    {c.previousName && c.previousName + ' → '}
                    {c.name}
                    {room && (
                      <span className={styles.dimensions}>
                        {' '}
                        {resized && before.bounds.width + ' × ' + before.bounds.height + ' → '}
                        {room.bounds.width} × {room.bounds.height}
                        {room.recess ? (room.recess.side === 'both' ? ' · T' : ' · L') : ''}
                      </span>
                    )}
                  </strong>
                  <small>{summary}</small>
                </summary>
                {c.moved.length > 0 && <p>Moved {c.moved.join(' · ')}</p>}
                {c.added.length > 0 && <p>Added {c.added.join(' · ')}</p>}
                {c.decor.length > 0 && <p>Decor · {c.decor.join(' · ')}</p>}
              </details>
            );
          })}
        </div>
      </div>
    </>
  );
}
