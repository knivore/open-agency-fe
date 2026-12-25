import { Fragment, useState } from 'react';
import { Armchair, BriefcaseBusiness, ChevronRight, Users } from 'lucide-react';
import WorkspaceSearch from '@/components/app-shell/WorkspaceSearch';
import { Button } from '@/components/library/shadcn/button';
import styles from './live.module.css';

const sections = { Agents: Users, Work: BriefcaseBusiness, Items: Armchair };
type Section = keyof typeof sections;
type Row = {
  group?: string;
  id: string;
  title: string;
  detail: string;
  selected: boolean;
  select: () => void;
};

export function FloorDirectory({ groups }: { groups: Record<Section, () => Row[]> }) {
  const [section, setSection] = useState<Section>('Agents');
  const [query, setQuery] = useState('');
  const rows = groups[section]().filter((row) =>
    [row.group, row.title, row.detail]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  if (section === 'Agents')
    rows.sort(
      (a, b) => (a.group ?? '').localeCompare(b.group ?? '') || a.title.localeCompare(b.title)
    );
  return (
    <div className={styles.directory}>
      <div role="group" aria-label="Browse office" className={styles.sections}>
        {(Object.keys(sections) as Section[]).map((key) => {
          const Icon = sections[key];
          return (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              key={key}
              aria-pressed={section === key}
              onClick={() => {
                setSection(key);
                setQuery('');
              }}
            >
              <Icon size={15} />
              {key}
            </Button>
          );
        })}
      </div>
      <WorkspaceSearch
        label={'Search ' + section.toLowerCase()}
        value={query}
        onChange={setQuery}
      />
      <div key={section} className={styles.roster}>
        <h3>
          {section === 'Work'
            ? 'Active work'
            : section === 'Items'
              ? 'Items on this floor'
              : 'Agents'}{' '}
          ({rows.length})
        </h3>
        {rows.length === 0 && (
          <p role="status">
            {query.trim()
              ? 'No matches. Try another search.'
              : section === 'Work'
                ? 'No active work.'
                : section === 'Agents'
                  ? 'No agents available.'
                  : 'No items on this floor.'}
          </p>
        )}
        {rows.map((row, index) => (
          <Fragment key={row.id}>
            {row.group && row.group !== rows[index - 1]?.group && (
              <h4 className={styles.department}>{row.group}</h4>
            )}
            <Button
              aria-label={[row.title, row.detail].filter(Boolean).join(' ')}
              variant="ghost"
              type="button"
              aria-pressed={row.selected}
              onClick={row.select}
            >
              <span>
                <b>{row.title}</b>
                {row.detail}
              </span>
              <ChevronRight size={16} aria-hidden />
            </Button>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
