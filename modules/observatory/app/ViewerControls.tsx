import { Input } from '@/components/library/shadcn/input';
import { Search } from 'lucide-react';
import type { ObservatoryLayoutIssue } from '@/modules/observatory/engine/world/layoutTypes';
import styles from './ObservatoryRuntimeSurface.module.css';

export function PublishedLayoutEmptyState({
  issues,
  status,
}: {
  issues: ObservatoryLayoutIssue[];
  status: 'invalid' | 'loading' | 'missing' | 'ready';
}) {
  const title =
    status === 'loading'
      ? 'Loading published Observatory layout'
      : 'No published Observatory layout';
  const description =
    status === 'invalid'
      ? 'A published layout was found, but it failed schema validation. Open the builder, import or repair the layout JSON, then publish again.'
      : 'Publish a layout from the builder before this runtime view renders in /runs or embed mode.';

  return (
    <section className={styles.emptyState} aria-label="Observatory published layout status">
      <div>
        <p className={styles.eyebrow}>Published runtime view</p>
        <h3 className={styles.emptyTitle}>{title}</h3>
        <p className={styles.emptyDescription}>{description}</p>
        {issues.length > 0 ? (
          <ul className={styles.emptyIssues}>
            {issues.slice(0, 4).map((issue) => (
              <li key={`${issue.path}:${issue.reason}`}>
                {issue.path}: {issue.reason}
              </li>
            ))}
          </ul>
        ) : null}
        <a className={`${styles.button} ${styles.emptyAction}`} href="/observatory/builder">
          Open builder
        </a>
      </div>
    </section>
  );
}

export function ObservatoryViewerControls({
  layerFilter,
  maps,
  onLayerFilterChange,
  onMapChange,
  onRoomFilterChange,
  onSearchChange,
  roomFilter,
  search,
  selectedMapId,
}: {
  layerFilter: 'all' | 'agents' | 'objects';
  maps: Array<{ id: string; name: string }>;
  onLayerFilterChange: (filter: 'all' | 'agents' | 'objects') => void;
  onMapChange: (mapId: string) => void;
  onRoomFilterChange: (filter: 'all' | 'commons' | 'runtime' | 'workspace') => void;
  onSearchChange: (search: string) => void;
  roomFilter: 'all' | 'commons' | 'runtime' | 'workspace';
  search: string;
  selectedMapId: string | null;
}) {
  return (
    <div className={styles.viewerContent}>
      <div className={styles.viewerFilters}>
        <div className={styles.viewerFilterRow}>
          {maps.map((map) => (
            <button
              key={map.id}
              className={`${styles.viewerFilterChip} ${selectedMapId === map.id ? styles.viewerFilterChipActive : ''}`}
              onClick={() => onMapChange(map.id)}
              type="button"
            >
              {map.name}
            </button>
          ))}
          <button
            className={`${styles.viewerFilterChip} ${roomFilter === 'all' ? styles.viewerFilterChipActive : ''}`}
            onClick={() => onRoomFilterChange('all')}
            type="button"
          >
            All Rooms
          </button>
          <button
            className={`${styles.viewerFilterChip} ${roomFilter === 'runtime' ? styles.viewerFilterChipActive : ''}`}
            onClick={() => onRoomFilterChange('runtime')}
            type="button"
          >
            Runtime Floor
          </button>
          <button
            className={`${styles.viewerFilterChip} ${roomFilter === 'workspace' ? styles.viewerFilterChipActive : ''}`}
            onClick={() => onRoomFilterChange('workspace')}
            type="button"
          >
            Workspaces
          </button>
          <button
            className={`${styles.viewerFilterChip} ${roomFilter === 'commons' ? styles.viewerFilterChipActive : ''}`}
            onClick={() => onRoomFilterChange('commons')}
            type="button"
          >
            Commons
          </button>
          <button
            className={`${styles.viewerFilterChip} ${layerFilter === 'all' ? styles.viewerFilterChipActive : ''}`}
            onClick={() => onLayerFilterChange('all')}
            type="button"
          >
            All Presences
          </button>
          <button
            className={`${styles.viewerFilterChip} ${layerFilter === 'agents' ? styles.viewerFilterChipActive : ''}`}
            onClick={() => onLayerFilterChange('agents')}
            type="button"
          >
            Agents
          </button>
          <button
            className={`${styles.viewerFilterChip} ${layerFilter === 'objects' ? styles.viewerFilterChipActive : ''}`}
            onClick={() => onLayerFilterChange('objects')}
            type="button"
          >
            Objects
          </button>
        </div>
        <label className={styles.viewerSearch}>
          <Search aria-hidden className={styles.viewerSearchIcon} />
          <Input
            className={styles.viewerSearchInput}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Filter by room, agent, object, or runtime event"
            value={search}
          />
        </label>
      </div>
      <div className={styles.viewerLegend}>
        <div className={styles.viewerLegendItem}>
          <span className={`${styles.viewerLegendSwatch} ${styles.viewerLegendLive}`} />
          <span>Live event</span>
        </div>
        <div className={styles.viewerLegendItem}>
          <span className={`${styles.viewerLegendSwatch} ${styles.viewerLegendAgent}`} />
          <span>Agent presence</span>
        </div>
        <div className={styles.viewerLegendItem}>
          <span className={`${styles.viewerLegendSwatch} ${styles.viewerLegendObject}`} />
          <span>Runtime object</span>
        </div>
      </div>
    </div>
  );
}

export function RuntimeStatusMetric({ label, value }: { label: string; value: number }) {
  return (
    <span className={styles.runtimeStatusMetric}>
      <strong>{value}</strong>
      <span>{label}</span>
    </span>
  );
}
