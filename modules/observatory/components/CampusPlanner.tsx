import { useSession } from 'next-auth/react';
import { useCampusPreferences } from '../live/useCampusPreferences';
import { generate, type Pattern } from '../world-sim/generate';
import { NativeSelect } from '@/components/library/shadcn/select';
import {
  resolveGrounds,
  groundIssue,
  moveLot,
  kinds,
  key,
  type Grounds,
  type Point,
  type Kind,
} from '../world-sim/grounds';
import { sites } from '../generation/campus';
import { useMemo, useState, useId } from 'react';
import { Input } from '@/components/library/shadcn/input';
import { Campus } from '../live/Campus';
import { campusPlan } from '../generation/campus';
import type { RedesignProps } from './FloorRedesign';
import styles from './SetupLibrary.module.css';

function CampusPreferences() {
  const id = useId();
  const owner = useSession().data?.user?.id;
  const { weather, power, save } = useCampusPreferences(owner);
  const [failed, setFailed] = useState(false);
  const group = (name: 'lamps' | 'weather', label: string, selected: string, options: string[]) => (
    <fieldset disabled={!owner} aria-describedby={id + '-help'}>
      <legend>{label}</legend>
      {options.map((option) => {
        const value = option.toLowerCase();
        const control = id + name + value;
        return (
          <label key={option} htmlFor={control}>
            <Input
              type="radio"
              id={control}
              name={id + name}
              value={value}
              checked={selected === value}
              onChange={() => setFailed(!save(name, value))}
            />
            {option}
          </label>
        );
      })}
    </fieldset>
  );
  return (
    <div className={styles.preferences}>
      {group('weather', 'Local weather', weather ? 'on' : 'off', ['Off', 'On'])}
      {group('lamps', 'Lamp defaults', power === undefined ? 'auto' : power ? 'on' : 'off', ['Auto', 'On', 'Off'])}
      <p id={id + '-help'}>
        Saved on this browser. Local weather shares your approximate location with Open-Meteo
        while viewing the garden. Auto lights desks during work and garden lamps at dusk.
      </p>
      {failed && <p role="alert">Could not save this preference. Check browser storage.</p>}
    </div>
  );
}

export function CampusPlanner({ layout, assets, disabled, onEdit, close }: RedesignProps) {
  const id = useId();
  const maps = layout.world.maps;
  const levels = [...maps, ...(layout.world.reserveFloors ?? [])];
  const [names, setNames] = useState(() => levels.map((m) => m.building ?? 'Main'));
  const plan = useMemo(() => campusPlan(layout, names, assets), [layout, names, assets]);
  const [custom, edit] = useState<Grounds>();
  const [pattern, setPattern] = useState<Pattern>('court');
  const [tool, setTool] = useState('path');
  const [note, say] = useState('');
  const buildings = sites(plan.layout.world.maps);
  const grounds = resolveGrounds(
    buildings.map((group) => group.floors[0].id),
    custom ?? layout.world.grounds
  );
  function generateGrounds() {
    const inputs = buildings.map(({ floors }) => ({
      id: floors[0].id,
      desks: floors.reduce(
        (sum, floor) => sum + floor.objects.filter((o) => o.runtime?.role === 'workstation').length,
        0
      ),
    }));
    if (inputs.length > 128 || !inputs.length) {
      say('Choose between 1 and 128 active buildings.');
      return;
    }
    const result = generate(inputs, pattern);
    edit(result);
    say(
      'New grounds preview · ' +
        inputs.reduce((n, b) => n + b.desks, 0) +
        ' desks · ' +
        result.items.filter((i) => i.kind === 'path').length +
        ' path tiles. Applying replaces the outdoor design.'
    );
  }
  const place = (p: Point) => {
    const [kind, index] = tool.split(':');
    const next = kind === 'move' ? moveLot(grounds, Number(index), p) : structuredClone(grounds);
    if (kind === 'move' || kind === 'gate') {
      const lot = next.lots[Number(index)];
      if (!lot) return;
      if (kind === 'gate') lot.door = p.x < lot.x ? -2 : p.x > lot.x ? 2 : 0;
    } else {
      next.items = next.items.filter((i) => key(i) !== key(p));
      if (kind !== 'erase') next.items.push({ ...p, kind: kind as Kind });
    }
    const issue = groundIssue(next);
    if (issue) {
      say(issue);
      return;
    }
    edit(next);
    say(
      (kind === 'erase'
        ? 'Cleared tile'
        : kind === 'move'
          ? 'Moved building'
          : kind === 'gate'
            ? 'Changed entrance'
            : 'Placed ' + kind) +
        ' · ' +
        (p.x + 1) +
        ', ' +
        (p.y + 1)
    );
  };
  const changed = !!custom || levels.some((m, i) => (m.building ?? 'Main') !== names[i]?.trim());
  return (
    <section className={styles.form + ' ' + styles.redesign}>
      <p>
        Use the same building name for adjacent levels to connect them with stairs. Different
        buildings share an outdoor path. Furniture and home desks stay in place.
      </p>
      <CampusPreferences />
      <div className={styles.campusFields}>
        {levels.map((map, i) => {
          const label = 'Building for Level ' + (i + 1);
          return (
            <label key={map.id} htmlFor={id + i}>
              L{i + 1} · {map.name.replace(/^Level \d+\s*-\s*/, '')}
              {i >= maps.length ? ' (reserve)' : ''}
              <Input
                id={id + i}
                aria-label={label}
                value={names[i] ?? ''}
                maxLength={36}
                onChange={(e) => setNames(names.map((v, j) => (j === i ? e.target.value : v)))}
              />
            </label>
          );
        })}
      </div>
      {maps.length < 2 && <p>Add or restore another level to connect a second building.</p>}
      {plan.message ? (
        <p role="status">{plan.message}</p>
      ) : (
        <>
          <div className={styles.row}>
            <NativeSelect
              aria-label="Campus pattern"
              value={pattern}
              onChange={(event) => setPattern(event.target.value as Pattern)}
            >
              <option value="court">Central courtyard</option>
              <option value="grove">Woodland walk</option>
            </NativeSelect>
            <button type="button" onClick={generateGrounds}>
              Generate grounds
            </button>
          </div>
          <div className={styles.row}>
            <NativeSelect
              aria-label="Landscape tool"
              value={tool}
              onChange={(e) => {
                setTool(e.target.value);
                say('');
              }}
            >
              {buildings.map(({ name }, i) => (
                <option key={i} value={'move:' + i}>
                  Move · {name}
                </option>
              ))}
              {buildings.map(({ name }, i) => (
                <option key={i} value={'gate:' + i}>
                  Entrance · {name}
                </option>
              ))}
              {[...kinds, 'erase'].map((kind) => (
                <option key={kind} value={kind}>
                  {kind[0].toUpperCase() + kind.slice(1)}
                </option>
              ))}
            </NativeSelect>
            <button
              type="button"
              disabled={!custom}
              onClick={() => {
                edit(undefined);
                say('Restored original grounds.');
              }}
            >
              Reset grounds
            </button>
          </div>
          <p role="status">
            {note ||
              (tool.startsWith('move:')
                ? 'Select the front centre of the building. Paving under the new footprint will be cleared.'
                : 'Select a tile or use arrows and Enter. For an entrance, choose the left, centre or right of the building.')}
          </p>
          <Campus maps={plan.layout.world.maps} grounds={grounds} onTile={place} />
        </>
      )}
      <div className={styles.row}>
        <button type="button" onClick={() => setNames(levels.map(() => 'Main'))}>
          Join all levels
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={disabled || !!plan.message || !changed}
          onClick={() => {
            onEdit({
              layout: { ...plan.layout, world: { ...plan.layout.world, grounds } },
              changed: true,
              issues: [],
              message: 'Updated campus in draft.',
            });
            close();
          }}
        >
          Apply campus to draft
        </button>
      </div>
    </section>
  );
}
