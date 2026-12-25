import { useId, useState } from 'react';
import { Building2 } from 'lucide-react';
import { FormField } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { departments, type Department } from './departments';
import type { Assignment, Change, Seating } from './organization';
import { stationKey, type Station } from './stations';
import styles from './HomeStation.module.css';

type Props = {
  assignment: Assignment;
  suggested: Department;
  data: Seating;
  edit: boolean;
  pending: boolean;
  save: (change: Change) => Promise<Seating>;
};
const stationLabel = (s: Station) => [s.level, s.label, 'Station ' + s.number].join(' · ');

export function HomeStation({ assignment, suggested, data, edit, pending, save }: Props) {
  const id = useId();
  const key = assignment.home && stationKey(assignment.home);
  const current = key && data.stations.find((s) => stationKey(s) === key);
  const pinned = current && assignment.pinned ? stationKey(current) : '';
  const [department, setDepartment] = useState<Department | ''>(assignment.override ?? '');
  const [station, setStation] = useState(pinned);
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  const changed = department !== (assignment.override ?? '') || station !== pinned;
  const occupied = new Set(
    data.assignments.flatMap((a) => (a.id !== assignment.id && a.home ? [stationKey(a.home)] : []))
  );
  async function submit() {
    setMessage('');
    try {
      await save({ id: assignment.id, department: department || null, station: station || null });
      setOpen(false);
    } catch (error) {
      setMessage((error as Error).message);
    }
  }
  return (
    <div className={styles.home}>
      <div className={styles.heading}>
        <Building2 size={15} aria-hidden />
        <strong>{assignment.department}</strong>
        {edit && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Close' : 'Edit seating'}
          </Button>
        )}
      </div>
      <div>
        {current
          ? (assignment.pinned ? 'Pinned' : 'Home') + ' · ' + stationLabel(current)
          : 'No permanent workstation available'}
      </div>
      {edit && open && (
        <div id={id} className={styles.fields}>
          <FormField label="Department" htmlFor={id + '-department'}>
            <NativeSelect
              id={id + '-department'}
              value={department}
              onChange={(e) => setDepartment(e.target.value as Department | '')}
            >
              <option value="">Automatic · {suggested}</option>
              {departments.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField
            label="Home workstation"
            htmlFor={id + '-desk'}
            description="Choose a station to keep it through role changes. Automatic seats follow the department."
          >
            <NativeSelect
              id={id + '-desk'}
              value={station}
              onChange={(e) => setStation(e.target.value)}
            >
              <option value="">Automatic</option>
              {data.stations.map((s) => (
                <option
                  key={stationKey(s)}
                  value={stationKey(s)}
                  disabled={occupied.has(stationKey(s))}
                >
                  {stationLabel(s)}
                  {occupied.has(stationKey(s)) ? ' · Occupied' : ''}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          {message && <p role="alert">{message}</p>}
          <Button
            type="button"
            size="sm"
            disabled={!changed || pending || occupied.has(station)}
            onClick={submit}
          >
            {pending ? 'Saving…' : 'Save seating'}
          </Button>
        </div>
      )}
    </div>
  );
}
