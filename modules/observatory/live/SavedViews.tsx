import { type ReactNode, useId, useState, useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star, Trash2 } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { NativeSelect } from '@/components/library/shadcn/select';
import { FormField } from '@/components/app-shell/FormSection';
import type { LiveCamera } from '../engine/rendering/liveCamera';
import {
  type Bookmark,
  type ViewPreferences,
  bookmarkKey,
  initialViews,
  parseViews,
  maxViews,
} from './preferences';
import styles from './live.module.css';

export function useViews(accountId?: string, environment = 'published') {
  const queryKey = ['observatory', 'views', accountId, environment];
  const client = useQueryClient();
  const load = async (signal?: AbortSignal, settings?: ViewPreferences) => {
    const response = await fetch(
      '/api/observatory/views?environment=' + encodeURIComponent(environment),
      {
        signal,
        cache: 'no-store',
        method: settings ? 'PUT' : 'GET',
        headers: {
          'X-Observatory-User': encodeURIComponent(accountId ?? ''),
          'Content-Type': 'application/json',
        },
        body: settings ? JSON.stringify(settings) : undefined,
      }
    );
    const result = response.ok && parseViews(await response.json());
    if (!result) throw new Error('Unable to load views');
    return result;
  };
  const query = useQuery({
    queryKey,
    enabled: !!accountId,
    queryFn: ({ signal }) => load(signal),
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: (next: ViewPreferences) => load(undefined, next),
    onSuccess: async (updated) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, updated);
    },
  });
  return {
    settings: query.data ?? initialViews,
    save: mutation.mutate,
    disabled: !query.data || mutation.isPending,
    failed: query.isError,
    saveFailed: mutation.isError,
    retry: () => void query.refetch(),
  };
}

type Props = {
  children?: ReactNode;
  views: ReturnType<typeof useViews>;
  camera: LiveCamera;
  floor: string;
  favourite?: Bookmark;
  label: (item: Bookmark) => string | undefined;
  open: (item: Bookmark) => void;
};
export function SavedViews({ children, views, camera, floor, favourite, label, open }: Props) {
  const id = useId();
  const [name, setName] = useState('');
  // Phaser creates the canvas before the first camera frame. Only subscribe
  // to readiness so a moving agent does not rerender the form on every tick.
  const ready = useSyncExternalStore(
    camera.subscribe,
    () => !!camera.viewport(),
    () => false
  );
  const { settings, save, disabled } = views;
  const { bookmarks } = settings;
  const contains = (item: Bookmark) => bookmarks.some((b) => bookmarkKey(b) === bookmarkKey(item));
  const full = bookmarks.length >= maxViews;
  const selected = !!favourite && contains(favourite);
  const remove = (item: Bookmark) =>
    save({ ...settings, bookmarks: bookmarks.filter((b) => bookmarkKey(b) !== bookmarkKey(item)) });
  const add = (item: Bookmark, onSuccess?: () => void) =>
    save({ ...settings, bookmarks: [...bookmarks, item] }, { onSuccess });
  const duplicate = bookmarks.some(
    (b) =>
      b.kind === 'view' && b.floor === floor && b.name.toLowerCase() === name.trim().toLowerCase()
  );
  return (
    <details className={styles.saved}>
      <summary>My views{bookmarks.length ? ' (' + bookmarks.length + ')' : ''}</summary>
      {children}
      {views.failed && (
        <p role="status">
          Views unavailable.{' '}
          <Button variant="ghost" size="sm" onClick={views.retry}>
            Retry
          </Button>
        </p>
      )}
      {views.saveFailed && <p role="status">Your changes could not be saved. Try again.</p>}
      {bookmarks.map((item) => {
        const target = label(item);
        return (
          <div key={bookmarkKey(item)} className={styles.viewRow}>
            <Button variant="ghost" disabled={!target} onClick={() => open(item)}>
              {target ?? 'Unavailable ' + item.kind}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={disabled}
              aria-label={'Remove ' + (target ?? item.kind)}
              onClick={() => remove(item)}
            >
              <Trash2 size={15} />
            </Button>
          </div>
        );
      })}
      {full && <p>Remove a view to save another.</p>}
      {favourite ? (
        <Button
          className={styles.favourite}
          size="sm"
          variant="outline"
          disabled={disabled || (!selected && full)}
          aria-pressed={selected}
          onClick={() => (selected ? remove(favourite) : add(favourite))}
        >
          <Star size={15} fill={selected ? 'currentColor' : 'none'} />
          {selected ? 'Remove favourite' : 'Favourite ' + favourite.kind}
        </Button>
      ) : (
        <p>Choose a room or agent to add a favourite.</p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const view = camera.viewport();
          if (!view || !name.trim() || disabled || duplicate || full) return;
          const { x, y, zoom } = view;
          add({ kind: 'view', floor, name: name.trim(), pose: { x, y, zoom } }, () => setName(''));
        }}
      >
        <FormField
          htmlFor={id}
          label="Save current view"
          error={duplicate ? 'Choose another name.' : undefined}
        >
          <Input
            id={id}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={disabled || full}
            placeholder="View name"
            maxLength={48}
          />
        </FormField>
        <Button
          type="submit"
          variant="outline"
          disabled={!ready || disabled || !name.trim() || duplicate || full}
        >
          Save
        </Button>
      </form>
      <FormField htmlFor={id + '-lighting'} label="Lighting">
        <NativeSelect
          className={styles.rooms}
          id={id + '-lighting'}
          disabled={disabled}
          value={settings.lighting}
          onChange={(e) =>
            save({ ...settings, lighting: e.target.value as ViewPreferences['lighting'] })
          }
        >
          <option value="dawn">Dawn</option>
          <option value="day">Day</option>
          <option value="dusk">Dusk</option>
          <option value="night">Night</option>
          <option value="local">Local time</option>
        </NativeSelect>
      </FormField>
      <FormField htmlFor={id + '-routine'} label="Garden routine">
        <NativeSelect
          id={id + '-routine'}
          className={styles.rooms}
          disabled={disabled}
          value={settings.routine ?? 'off'}
          onChange={(e) =>
            save({ ...settings, routine: e.target.value as ViewPreferences['routine'] })
          }
        >
          <option value="off">Manual visits only</option>
          <option value="balanced">Daily variety</option>
          <option value="active">Exercise and games</option>
          <option value="social">Shared activities</option>
        </NativeSelect>
      </FormField>
      <FormField htmlFor={id + '-weather'} label="Weather">
        <NativeSelect
          id={id + '-weather'}
          className={styles.rooms}
          value={settings.weather ?? 'clear'}
          disabled={disabled}
          onChange={(e) =>
            save({ ...settings, weather: e.target.value as ViewPreferences['weather'] })
          }
        >
          <option value="clear">Clear</option>
          <option value="clouds">Cloudy</option>
          <option value="rain">Rain</option>
          <option value="snow">Snow</option>
          <option value="changing">Changing · simulated</option>
        </NativeSelect>
      </FormField>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-pressed={settings.ambient}
        disabled={disabled}
        onClick={() => save({ ...settings, ambient: !settings.ambient })}
      >
        Ambient light · {settings.ambient ? 'On' : 'Off'}
      </Button>
    </details>
  );
}
