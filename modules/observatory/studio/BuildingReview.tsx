import type { Model } from './ui';
import type { floorReport } from './shiftReport';
import styles from './studio.module.css';

export function BuildingReview({
  name,
  stats,
  locate,
}: {
  name: string;
  stats: ReturnType<typeof floorReport>;
  locate: Model['locate'];
}) {
  return (
    <section className={styles.stack} aria-label="Building recommendations">
      <h3>Building review · {name}</h3>
      <p>
        {stats.entries} tile entries · {stats.furniture.filter((item) => item.visits).length} of{' '}
        {stats.furniture.length} reachable stations visited
      </p>
      {stats.rooms.some((room) => room.visits > 0) && (
        <div className={styles.metrics} data-rooms="">
          {stats.rooms
            .filter((room) => room.visits > 0)
            .slice(0, 4)
            .map((room) => (
              <span key={room.id}>
                <strong>{room.visits} visits</strong>
                {room.name}
              </span>
            ))}
        </div>
      )}
      {stats.advice.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {stats.tips.slice(0, 3).map(({ item, reason, advice, spare }) => (
        <div key={item.id} className={styles.line}>
          <p>
            <b>
              {item.room} · {item.label}
            </b>{' '}
            · {reason}. {advice}
          </p>
          {locate && (
            <button
              type="button"
              aria-label={'Locate ' + (spare ?? item).label + ' in ' + (spare ?? item).room}
              onClick={() => locate((spare ?? item).id)}
            >
              Locate {spare ? 'alternative' : 'station'}
            </button>
          )}
        </div>
      ))}
      {!stats.advice.length && !stats.tips.length && (
        <p>No repeated pressure detected on the simulated routes.</p>
      )}
      {!!stats.furniture.length && (
        <details>
          <summary>Furniture use by destination</summary>
          <div className={styles.list}>
            {stats.furniture.map((item) => {
              const title =
                item.room +
                ' · ' +
                item.label +
                ' · ' +
                item.visits +
                ' visits · ' +
                item.blocked +
                ' delayed · ' +
                item.diverted +
                ' redirected';
              return locate ? (
                <button key={item.id} type="button" onClick={() => locate(item.id)}>
                  {title}
                </button>
              ) : (
                <p key={item.id}>{title}</p>
              );
            })}
          </div>
        </details>
      )}
      <small>
        Estimates use connected routes only. Delays count waiting for a station. Redirects count
        choosing an alternative when it was busy. Review suggestions before changing your draft.
      </small>
    </section>
  );
}
