import { useState } from 'react';
import { SetupPreview } from '../components/SetupPreview';
import { observatoryObjectGroup } from '../engine/world/officeAssemblies';
import { pointInRoom } from '../engine/world/roomShape';
import { repair } from './repair';
import { Contact, Picker, Plan, type Model } from './ui';
import styles from './studio.module.css';

export function Review({ report, index, assets, locate, apply, roomId }: Model) {
  const { tile, floors } = report,
    f = floors[index],
    { map, issues } = f;
  const [selected, select] = useState<number | null>(null);
  const [room, setRoom] = useState(map.rooms.find((r) => r.id === roomId)?.id ?? '');
  const [id, setId] = useState('');
  const [heat, setHeat] = useState(true);
  const [preview, setPreview] = useState<{
    source: typeof report;
    change: ReturnType<typeof repair>;
  }>();
  const proposal = preview?.source === report ? preview : undefined;
  const issue = selected !== null ? issues[selected] : undefined;
  const stops = f.stops.filter((s) => !room || s.object.roomId === room);
  const stop = issue
    ? f.stops.find((s) => s.id === issue.stopId)
    : (stops.find((s) => s.id === id) ?? stops[0]);
  const objectId = issue?.objectId ?? stop?.object.id;
  const target = issue
    ? (issue.roomId ?? map.objects.find((o) => o.id === objectId)?.roomId)
    : room || stop?.object.roomId;
  const group = objectId ? observatoryObjectGroup(map, objectId) : [];
  const change = proposal?.change;
  const after = change?.after.floors[index];
  const parts = after && objectId ? observatoryObjectGroup(after.map, objectId) : [];
  const completed = f.stops.filter((s) => s.back.length).length;
  const roomInfo = map.rooms.find((r) => r.id === target);
  const isolated = f.disconnected.filter(
    (p) => (!room && !issue) || !roomInfo || pointInRoom(p, roomInfo)
  );
  const allIssues = floors.flatMap((v) => v.issues);
  const reset = () => {
    select(null);
    setPreview(undefined);
  };
  return (
    <div className={styles.stack}>
      <div className={styles.metrics}>
        <span>
          <strong>{floors.length}</strong>Levels
        </span>
        <span>
          <strong>{allIssues.filter((v) => v.severity === 'error').length}</strong>Blocked in
          building
        </span>
        <span>
          <strong>{allIssues.filter((v) => v.severity === 'warning').length}</strong>To review
        </span>
        <span>
          <strong>
            {completed} / {f.stops.length}
          </strong>
          Round trips here
        </span>
        <span>
          <strong>
            {f.flights.filter((s) => s.ok).length} /{' '}
            {Number(index > 0) + Number(index + 1 < floors.length)}
          </strong>
          Links here
        </span>
      </div>
      <div className={styles.split}>
        <section className={styles.stack}>
          <div className={styles.line}>
            <Picker
              title="Room"
              value={room}
              options={[
                ['', 'Entire floor'],
                ...map.rooms.map((r): [string, string] => {
                  const routes = f.stops.filter((s) => s.object.roomId === r.id);
                  return [
                    r.id,
                    r.name +
                      (routes.length
                        ? ' · ' + routes.filter((s) => s.back.length).length + '/' + routes.length
                        : ''),
                  ];
                }),
              ]}
              onChange={(r) => {
                reset();
                setRoom(r);
                setId('');
              }}
            />
            <button type="button" aria-pressed={heat} onClick={() => setHeat(!heat)}>
              Traffic
            </button>
          </div>
          <Plan
            map={map}
            assets={assets}
            tile={tile}
            roomId={issue || room ? target : undefined}
            focus={objectId}
            paths={stop ? [stop.out] : []}
            heat={heat ? f.traffic : undefined}
          >
            {isolated.map((p) => (
              <rect
                key={p.x + ',' + p.y}
                x={p.x * tile}
                y={p.y * tile}
                width={tile}
                height={tile}
                fill="#b7243e"
                opacity={0.6}
              />
            ))}
          </Plan>
          <small>
            {stop?.out.length ? 'Green shows the selected route. ' : ''}
            {heat ? 'Darker orange tiles carry more test routes. ' : ''}
            {isolated.length ? isolated.length + ' isolated tiles in red.' : ''}
          </small>
          {issues.length ? (
            <>
              <h3>Floor checks · {issues.length}</h3>
              <div className={styles.list}>
                {issues.map((v, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={selected === i}
                    onClick={() => {
                      setPreview(undefined);
                      setRoom(
                        v.roomId ?? map.objects.find((o) => o.id === v.objectId)?.roomId ?? ''
                      );
                      select(i);
                    }}
                  >
                    {v.severity === 'error' ? 'Blocked' : 'Review'} ·{' '}
                    {[map.rooms.find((r) => r.id === v.roomId)?.name, v.message]
                      .filter(Boolean)
                      .join(' · ')}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p>No placement or access issues detected on this floor.</p>
          )}
        </section>
        <section className={styles.stack}>
          <Picker
            title="Interaction"
            value={issue ? '' : (stop?.id ?? '')}
            options={[
              ...(issue || !stops.length
                ? [['', issue ? 'Choose an interaction' : 'No contacts'] as [string, string]]
                : []),
              ...stops.map((s): [string, string] => [
                s.id,
                s.label +
                  ' · ' +
                  (assets.get(s.object.assetId)?.label ?? s.object.id) +
                  ' (' +
                  s.object.position.x +
                  ', ' +
                  s.object.position.y +
                  ')',
              ]),
            ]}
            onChange={(value) => {
              reset();
              setId(value);
            }}
          />
          {issue && <p className={styles.notice}>{issue.message}</p>}
          {roomInfo && (
            <b>
              {roomInfo.name} · {map.objects.filter((o) => o.roomId === target).length} pieces
            </b>
          )}
          {after ? (
            <div className={styles.pair}>
              {[f, after].map((v, n) => (
                <figure key={n}>
                  <figcaption>
                    {n ? 'Proposed' : 'Current'} · {v.issues.length} issues
                  </figcaption>
                  {issue?.doorTarget && change?.door ? (
                    <SetupPreview
                      large
                      assets={assets}
                      tile={tile}
                      parts={
                        roomInfo ? v.map.objects.filter((o) => o.roomId === target) : v.map.objects
                      }
                      room={roomInfo?.bounds ?? { x: 0, y: 0, ...v.map.size }}
                      entrances={[n ? change.door.entrance : issue.doorTarget.point]}
                    />
                  ) : group.length &&
                    (issue?.code === 'trim' || issue?.code === 'support' || stop?.slot?.seatId) ? (
                    <SetupPreview parts={n ? parts : group} assets={assets} tile={tile} large />
                  ) : (
                    <SetupPreview
                      large
                      assets={assets}
                      tile={tile}
                      parts={
                        roomInfo ? v.map.objects.filter((o) => o.roomId === target) : v.map.objects
                      }
                      room={roomInfo?.bounds ?? { x: 0, y: 0, ...v.map.size }}
                      highlight={objectId}
                      routes={v.stops
                        .filter((s) => s.object.id === objectId && s.back.length)
                        .slice(0, 1)
                        .map((s) => s.out)}
                    />
                  )}
                </figure>
              ))}
            </div>
          ) : group.length ? (
            <Contact objects={group} assets={assets} tile={tile} stop={stop} />
          ) : (
            <p>Choose a furnished room or a floor check.</p>
          )}
          {change?.door && (
            <p>
              Open both sides at tile ({change.door.entrance.x}, {change.door.entrance.y}) and clear
              the connection to ({change.door.landing.x}, {change.door.landing.y}).
            </p>
          )}
          {stop && (
            <p>
              {stop.label} ·{' '}
              {stop.back.length
                ? 'Out and back in ' + (stop.out.length + stop.back.length - 2) + ' steps'
                : 'No clear return'}
              {stop.slot ? ' · Facing ' + stop.slot.direction : ''}
            </p>
          )}
          {issue && proposal && !after && (
            <p role="status">
              No safe automatic change found. Inspect this location on the canvas.
            </p>
          )}
          <div className={styles.line}>
            {issue &&
              apply &&
              (!change ? (
                <button
                  type="button"
                  onClick={() =>
                    setPreview({ source: report, change: repair(report, index, issue, assets) })
                  }
                >
                  Preview repair
                </button>
              ) : (
                <>
                  <button
                    className={styles.action}
                    type="button"
                    onClick={() => apply(change.layout, 'Applied guided repair. Undo to revert.')}
                  >
                    Apply to draft
                  </button>
                  <button type="button" onClick={() => setPreview(undefined)}>
                    Discard
                  </button>
                </>
              ))}
            {locate && (
              <button type="button" onClick={() => locate(objectId, target || undefined)}>
                Show on canvas
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
