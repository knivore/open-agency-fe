import type { TeamDemand, TeamRoom } from '../generation/departmentPlan';
import styles from './SetupLibrary.module.css';

export function DepartmentSummary({
  teams,
  spare,
  residents,
  programs,
}: {
  teams: TeamDemand[];
  spare: number;
  residents: number;
  programs?: TeamRoom[][];
}) {
  const people = teams.reduce((n, t) => n + t.count, 0);
  const desks = people + teams.length * spare;
  const flex = Math.max(0, residents - desks);
  return (
    <section className={styles.departments} aria-label="Department assignments">
      <div>
        <strong>
          {people} {people === 1 ? 'agent' : 'agents'} · {teams.length}{' '}
          {teams.length === 1 ? 'department' : 'departments'}
        </strong>
        <span>
          {desks} dedicated {desks === 1 ? 'desk' : 'desks'}
          {flex > 0 &&
            ' + ' + flex + (flex === 1 ? ' flex desk' : ' flex desks') + ' for draft agents'}
        </span>
      </div>
      <ul>
        {teams.map(({ department, count }) => {
          const locations = programs?.flatMap((rooms, i) =>
            rooms
              .filter((room) => room.department === department)
              .map(
                (room) =>
                  'L' + (i + 1) + ' · ' + room.desks + (room.desks === 1 ? ' desk' : ' desks')
              )
          );
          return (
            <li key={department}>
              <b>{department}</b>
              <small>
                {count} {count === 1 ? 'agent' : 'agents'}
                {spare > 0 && ' + ' + spare + ' spare'}
              </small>
              {locations && <span>{locations.join(' / ')}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
