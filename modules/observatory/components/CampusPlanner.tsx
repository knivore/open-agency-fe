import { useMemo, useState, useId } from 'react';
import { Input } from '@/components/library/shadcn/input';
import { Campus } from '../live/Campus';
import { campusPlan } from '../generation/campus';
import type { RedesignProps } from './FloorRedesign';
import styles from './SetupLibrary.module.css';

export function CampusPlanner({ layout, assets, disabled, onEdit, close }: RedesignProps) {
  const id = useId();
  const maps = layout.world.maps;
  const levels = [...maps, ...(layout.world.reserveFloors ?? [])];
  const [names, setNames] = useState(() => levels.map((m) => m.building ?? 'Main'));
  const plan = useMemo(() => campusPlan(layout, names, assets), [layout, names, assets]);
  const changed = levels.some((m, i) => (m.building ?? 'Main') !== names[i]?.trim());
  return (
    <section className={styles.form + ' ' + styles.redesign}>
      <p>
        Use the same building name for adjacent levels to connect them with stairs. Different
        buildings share an outdoor path. Furniture and home desks stay in place.
      </p>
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
        <Campus maps={plan.layout.world.maps} />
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
              layout: plan.layout,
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
