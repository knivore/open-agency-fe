import { useState } from 'react';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Button } from '@/components/library/shadcn/button';
import { activities, isFacility, key, type Grounds, type Item } from '../world-sim/grounds';
import styles from './Campus.module.css';

type Props = {
  grounds: Grounds;
  available: (i: Item) => boolean;
  peers: { id: string; name: string }[];
  start: (item: Item, partner?: string) => void;
};
export function FacilityVisit({ grounds, peers, start, available }: Props) {
  const [choice, select] = useState('');
  const [partner, invite] = useState('');
  const options = grounds.items.flatMap((item) =>
    isFacility(item.kind) && available(item) ? [{ item, title: activities[item.kind] }] : []
  );
  const stop =
    options.find((o) => key(o.item) === choice) ??
    options.find((o) => o.item.kind === 'bench') ??
    options[0];
  if (!stop) return null;
  const unavailable = !!partner && !peers.some((p) => p.id === partner);
  return (
    <div className={styles.facility}>
      <NativeSelect
        aria-label="Garden activity"
        value={key(stop.item)}
        onChange={(e) => select(e.target.value)}
      >
        {options.map(({ item, title }) => (
          <option key={key(item)} value={key(item)}>
            {title} · {item.x + 1}, {item.y + 1}
          </option>
        ))}
      </NativeSelect>
      {(peers.length > 0 || partner) && (
        <NativeSelect
          aria-label="Garden companion"
          value={partner}
          onChange={(e) => invite(e.target.value)}
        >
          <option value="">Solo</option>
          {unavailable && (
            <option value={partner} disabled>
              Unavailable
            </option>
          )}
          {peers.map((p) => (
            <option key={p.id} value={p.id}>
              With {p.name}
            </option>
          ))}
        </NativeSelect>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={unavailable}
        onClick={() => start(stop.item, partner || undefined)}
      >
        Visit garden
      </Button>
    </div>
  );
}
