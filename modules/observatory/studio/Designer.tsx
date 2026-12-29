import { useMemo, useState } from 'react';
import { Input } from '@/components/library/shadcn/input';
import { getObservatoryPaletteGroups } from '../engine/assets/assetsPalette';
import type { ObservatoryObject as Piece } from '../engine/world/layoutTypes';
import { createOfficeAssetAssembly } from '../engine/world/officeAssemblies';
import { placeParts, type FurnitureSetup } from '../engine/world/furnitureCombinations';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';
import { Contact, Picker, message, type Model } from './ui';
import { artIssues, contacts } from './inspect';
import { design, assignRole } from './rooms';
import styles from './studio.module.css';

type Props = Model & {
  setups: FurnitureSetup[];
  current?: FurnitureSetup;
  pieces: Piece[];
  saveEntry: (v: FurnitureSetup) => void;
};
export function Designer({
  assets,
  index,
  report,
  setups,
  current,
  pieces,
  saveEntry,
  save,
}: Props) {
  const { tile } = report;
  const [source, setSource] = useState(current?.id ?? '');
  const [parts, setParts] = useState<Piece[]>(() =>
    current ? placeParts(current, { x: 0, y: 0 }, tile) : []
  );
  const [name, setName] = useState(''),
    [purpose, setPurpose] = useState(current?.purpose ?? '');
  const [id, setId] = useState(''),
    [intent, setIntent] = useState(''),
    [error, setError] = useState('');
  const [query, setQuery] = useState(''),
    [assetId, setAsset] = useState('');
  // Use the same reviewed pieces, joined ends and search labels as the canvas.
  const matches = useMemo(
    () =>
      getObservatoryPaletteGroups({ search: query })
        .flatMap((g) => g.assets)
        .filter(
          (a) => assets.has(a.assetId) && (a.category === 'furniture' || a.category === 'decor')
        ),
    [query, assets]
  );
  const choices = matches.slice(0, 80);
  const picked = choices.find((a) => a.assetId === assetId) ?? choices[0];
  const asset = picked && assets.get(picked.assetId);
  const part = parts.find((o) => o.id === id) ?? parts[0];
  function update(changes: Partial<Piece>) {
    setParts(parts.map((o) => (o === part ? { ...o, ...changes } : o)));
    setError('');
  }
  function load(value: string) {
    try {
      const setup =
        value === 'selection'
          ? design(pieces, assets, tile, 'Selection', '')
          : setups.find((s) => s.id === value);
      setSource(value);
      setParts(setup ? placeParts(setup, { x: 0, y: 0 }, tile) : []);
      setPurpose(setup?.purpose ?? '');
      setId('');
      setIntent('');
      setError('');
    } catch (e) {
      setError(message(e));
    }
  }
  function append() {
    if (!asset) return;
    const group = createOfficeAssetAssembly(asset, { x: 0, y: 0 }, assets, tile);
    const ids = new Map(group.map((o) => [o.id, 'part:' + crypto.randomUUID()]));
    setParts([
      ...parts,
      ...group.map((o) => ({
        ...o,
        id: ids.get(o.id)!,
        runtime: { ...o.runtime, targetObjectId: ids.get(o.runtime?.targetObjectId ?? '') },
      })),
    ]);
    setId(ids.get(group[0].id)!);
    setError('');
  }
  // Resolve poses on an isolated stage with a clear perimeter. The editor
  // keeps original relative offsets and rechecks placement in the destination.
  const stage = useMemo(() => {
    if (!parts.length) return;
    const x = Math.min(...parts.map((o) => o.position.x)),
      y = Math.min(...parts.map((o) => o.position.y));
    const objects = parts.map((o) => ({
      ...o,
      roomId: 'room:stage',
      position: { x: o.position.x - x + 3, y: o.position.y - y + 4 },
    }));
    const size = {
      width: Math.max(...objects.map((o) => o.position.x + (o.size?.width ?? 1))) + 3,
      height: Math.max(...objects.map((o) => o.position.y + (o.size?.height ?? 1))) + 3,
    };
    const map = {
      ...report.floors[index].map,
      objects,
      size,
      stairs: [],
      agents: [],
      rooms: [
        {
          id: 'room:stage',
          name: 'Stage',
          kind: 'commons' as const,
          bounds: { x: 0, y: 0, ...size },
        },
      ],
    };
    return {
      objects,
      stops: contacts(map, assets, tile),
      warnings: [
        ...artIssues(map, assets, tile),
        ...inspectObservatoryMap(map, assets, tile).issues,
      ],
    };
  }, [parts, assets, tile, report, index]);
  const stop = stage?.stops.find((s) => s.id === intent) ?? stage?.stops[0];
  const title = (o: Piece) =>
    String(1 + parts.indexOf(o)) + ' · ' + (assets.get(o.assetId)?.label ?? o.assetId);
  return (
    <div className={styles.split}>
      <div className={styles.stack}>
        <Picker
          title="Start from"
          value={source}
          options={[
            ['', 'Empty setup'],
            ...(pieces.length ? [['selection', 'Canvas selection'] as [string, string]] : []),
            ...setups.map((s): [string, string] => [s.id, s.group + ' · ' + s.label]),
          ]}
          onChange={load}
        />
        {stage && (
          <>
            <Contact
              objects={stage.objects}
              assets={assets}
              tile={tile}
              stop={stop}
              focus={part?.id}
            />
            {stage.stops.length > 0 && (
              <Picker
                title="Test action"
                value={stop?.id ?? ''}
                options={stage.stops.map((s, i) => [
                  s.id,
                  i + 1 + ' · ' + s.label + (s.slot ? ' · ' + s.slot.direction : ' · blocked'),
                ])}
                onChange={setIntent}
              />
            )}
            {stage.warnings.length > 0 && (
              <p className={styles.notice}>{stage.warnings[0].message}</p>
            )}
          </>
        )}
        <div className={styles.line}>
          <label>
            Find artwork
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search furniture"
            />
          </label>
          <Picker
            title={matches.length > 80 ? 'Artwork · refine for more' : 'Artwork'}
            value={asset?.id ?? ''}
            options={choices.map((a) => [a.assetId, a.label])}
            onChange={setAsset}
          />
          <button type="button" disabled={!asset} onClick={append}>
            Add part
          </button>
        </div>
      </div>
      <div className={styles.stack}>
        {part && (
          <>
            <Picker
              title="Edit part"
              value={part.id}
              options={parts.map((o) => [o.id, title(o)])}
              onChange={setId}
            />
            <Picker
              title="Interaction role"
              value={part.runtime?.role ?? ''}
              options={[
                ...new Set([
                  '',
                  'workstation',
                  'workstation-seat',
                  'meeting-seat',
                  'visitor-seat',
                  'scenery',
                  part.runtime?.role ?? '',
                ]),
              ].map((r) => [r, r ? r.replaceAll('-', ' ') : 'From artwork'])}
              onChange={(role) => update(assignRole(part, role))}
            />
            <Picker
              title="Attached to"
              value={part.runtime?.targetObjectId ?? ''}
              options={[
                ['', 'Independent'],
                ...parts.filter((o) => o !== part).map((o): [string, string] => [o.id, title(o)]),
              ]}
              onChange={(target) =>
                update({ runtime: { ...part.runtime, targetObjectId: target || undefined } })
              }
            />
            {(['position', 'offsetPx'] as const).map((k) => (
              <div className={styles.pair} key={k}>
                {(['x', 'y'] as const).map((axis) => {
                  const point =
                    k === 'position' ? part.position : (part.render?.offsetPx ?? { x: 0, y: 0 });
                  const max = k === 'position' ? 48 : 512;
                  return (
                    <label key={axis}>
                      {k === 'position' ? 'Tile' : 'Pixel'} {axis.toUpperCase()}
                      <Input
                        key={source + part.id}
                        type="number"
                        step={k === 'position' ? 1 : 'any'}
                        min={-max}
                        max={max}
                        defaultValue={point[axis]}
                        onBlur={(e) => {
                          e.target.value = String(point[axis]);
                        }}
                        onChange={(e) => {
                          if (!e.target.value) return;
                          const next = {
                            ...point,
                            [axis]: Math.min(
                              max,
                              Math.max(
                                -max,
                                k === 'position'
                                  ? Math.round(Number(e.target.value))
                                  : Number(e.target.value)
                              )
                            ),
                          };
                          update(
                            k === 'position'
                              ? { position: next }
                              : { render: { ...part.render, offsetPx: next } }
                          );
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            ))}
            <button
              type="button"
              disabled={parts.some((o) => o.runtime?.targetObjectId === part.id)}
              onClick={() => {
                setParts(parts.filter((o) => o !== part));
                setId('');
              }}
            >
              Remove part
            </button>
          </>
        )}
        <label>
          New setup name
          <Input maxLength={70} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Purpose
          <Input value={purpose} maxLength={140} onChange={(e) => setPurpose(e.target.value)} />
        </label>
        <button
          type="button"
          className={styles.action}
          disabled={!save || !name.trim() || !parts.length}
          onClick={() => {
            try {
              saveEntry(design(parts, assets, tile, name, purpose));
            } catch (e) {
              setError(message(e));
            }
          }}
        >
          Save as new setup
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}
