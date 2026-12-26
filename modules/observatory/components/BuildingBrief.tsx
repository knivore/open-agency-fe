import type { ReactNode } from 'react';
import { NativeSelect } from '@/components/library/shadcn/select';
import { arrangements, maxLevels, maxDesks, type Brief } from '../generation/buildingPlan';
import styles from './SetupLibrary.module.css';

type BriefControl = { brief: Brief; disabled: boolean; onChange: (b: Brief) => void };

export function TeamSpares({
  brief,
  disabled,
  onChange,
}: {
  brief: Pick<Brief, 'spare'>;
  disabled: boolean;
  onChange: (brief: Pick<Brief, 'spare'>) => void;
}) {
  return (
    <label>
      Spares per team
      <NativeSelect
        aria-label="Spares per team"
        value={brief.spare ?? 0}
        disabled={disabled}
        onChange={(e) => onChange({ ...brief, spare: Number(e.target.value) })}
      >
        <option value={0}>None</option>
        <option value={1}>1 desk</option>
        <option value={2}>2 desks</option>
      </NativeSelect>
    </label>
  );
}

export function BuildingBrief({
  brief,
  residents,
  disabled,
  onChange,
  children,
}: BriefControl & {
  residents: number;
  children: ReactNode;
}) {
  return (
    <div className={styles.brief}>
      {brief.teams ? (
        <TeamSpares
          brief={brief}
          disabled={disabled}
          onChange={({ spare }) => onChange({ ...brief, spare })}
        />
      ) : (
        <label>
          Workstations
          <NativeSelect
            aria-label="Workstations"
            value={brief.desks}
            disabled={disabled}
            onChange={(e) => onChange({ ...brief, desks: Number(e.target.value) })}
          >
            {Array.from({ length: maxDesks }, (_, j) => j + 1).map((n) => (
              <option key={n} value={n} disabled={n < residents}>
                {n}
              </option>
            ))}
          </NativeSelect>
        </label>
      )}
      <label>
        Levels
        <NativeSelect
          aria-label="Levels"
          disabled={disabled}
          value={brief.levels}
          onChange={(e) => onChange({ ...brief, levels: Number(e.target.value) })}
        >
          <option value={0}>Automatic</option>
          {Array.from({ length: maxLevels }, (_, j) => j + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label>
        Layout
        <NativeSelect
          aria-label="Layout"
          disabled={disabled}
          value={brief.arrangement}
          onChange={(e) =>
            onChange({ ...brief, arrangement: e.target.value as Brief['arrangement'] })
          }
        >
          {Object.entries(arrangements).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </label>
      {children}
    </div>
  );
}
