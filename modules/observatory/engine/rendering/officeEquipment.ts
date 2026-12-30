import type Phaser from 'phaser';
import type { ObservatoryAssetDefinition } from '../assets/assetRegistry';
import type { ObservatoryMap, ObservatoryObject } from '../world/layoutTypes';
import { observatoryObjectVisibleBounds } from '../world/objectGeometry';
import type { ObservatoryAgentVisualState as State } from './agentVisualState';

type Rect = ReturnType<typeof observatoryObjectVisibleBounds>;
type Mode = NonNullable<State['deskMode']>;
type Desk = { screen?: Rect; keyboard?: Rect; rear?: Rect };
const inset = (box: Rect, x: number, y: number, w: number, h: number) => ({
  x: box.x + x * box.width,
  y: box.y + y * box.height,
  width: w * box.width,
  height: h * box.height,
});

// Coordinates are fractions of each visible crop. A rear-facing display gets
// a power LED only. Never paint a front display over the back of a monitor.
export function deskSurfaces(
  objects: ObservatoryObject[],
  assets: ReadonlyMap<string, ObservatoryAssetDefinition>,
  tile: number
) {
  const desks = new Map<string, Desk>(),
    racks: Rect[] = [];
  for (const item of objects) {
    const desk = item.runtime?.targetObjectId;
    const rack = item.runtime?.role === 'server-rack';
    if ((!desk && !rack) || item.render?.quarterTurns) continue;
    const box = observatoryObjectVisibleBounds(
      item,
      assets.get(item.assetId),
      tile
    );
    if (rack) racks.push(inset(box, 0.7, 0.37, 0.1, 0.19));
    if (!desk) continue;
    const d = desks.get(desk) ?? {};
    const asset = item.assetId.split(':').pop();
    switch (asset) {
      case 'low-keyboard-light':
      case 'low-keyboard-dark':
        d.keyboard = box;
        break;
      case 'blue-screen-monitor-front':
      case 'blue-screen-monitor-on-stand':
        d.screen = inset(box, 0.13, 0.21, 0.74, 0.43);
        break;
      case 'tower-terminal-front':
        d.screen = inset(box, 0.12, 0.13, 0.7, 0.32);
        d.keyboard = inset(box, 0.11, 0.6, 0.72, 0.25);
        break;
      case 'dual-monitor-workstation-wide':
        d.screen = inset(box, 0.56, 0.16, 0.38, 0.27);
        d.keyboard = inset(box, 0.48, 0.81, 0.5, 0.18);
        break;
      case 'monitor-rear':
      case 'dual-monitor-rear':
      case 'laptop-rear':
      case 'blue-screen-monitor-angled-right':
        d.rear = inset(box, 0.77, 0.59, 0.08, 0.06);
        break;
      default:
        continue;
    }
    desks.set(desk, d);
  }
  return { desks, racks };
}

// One small graphics layer per scene. Only the steady desk loops tick;
// changes of task, seat, visibility and motion preference come from the feed.
export function officeEquipment(
  scene: Phaser.Scene,
  map: ObservatoryMap,
  assets: ReadonlyMap<string, ObservatoryAssetDefinition>,
  tile: number
) {
  const { desks, racks } = deskSurfaces(map.objects, assets, tile);
  let pixels: Phaser.GameObjects.Graphics | undefined;
  let timer: Phaser.Time.TimerEvent | undefined;
  let active: { desk: Desk; mode: Mode }[] = [];
  let load = 0,
    beat = 0;
  function paint() {
    if (!pixels) return;
    pixels.clear();
    const mark = (b: Rect, color: number) =>
      pixels!
        .fillStyle(color)
        .fillRect(
          Math.round(b.x),
          Math.round(b.y),
          Math.max(1, Math.round(b.width)),
          Math.max(1, Math.round(b.height))
        );
    for (const rack of racks) {
      for (let j = 0; j < 3; j++)
        mark(
          inset(rack, 0, 0.33 * j, 0.9, 0.18),
          load > j ? ((beat + j) % 4 === 0 ? 0x93ecff : 0x5bf1b7) : 0x41435d
        );
    }
    for (const [
      index,
      {
        desk: { screen, keyboard, rear },
        mode,
      },
    ] of active.entries()) {
      const phase = (beat + index) % 6;
      const ink = {
        write: 0x93e3ff,
        check: 0x79f4c8,
        process: 0xbcb7ff,
        wait: 0xffcb70,
      }[mode];
      if (rear) mark(rear, ink);
      if (screen) {
        mark(screen, 0x283c62);
        if (mode === 'wait') {
          for (const x of [0.31, 0.56])
            mark(inset(screen, x, 0.2, 0.13, 0.6), ink);
        } else if (mode === 'process') {
          for (let i = 0; i < 4; i++) {
            const h = 0.18 + 0.12 * ((phase + i) % 5);
            mark(inset(screen, 0.1 + i * 0.21, 0.87 - h, 0.13, h), ink);
          }
        } else {
          for (let i = 0; i < 3; i++) {
            const row = 0.14 + i * 0.29;
            const check = mode === 'check';
            if (check)
              mark(
                inset(screen, 0.08, row, 0.1, 0.14),
                i <= phase / 2 ? ink : 0x536180
              );
            mark(
              inset(
                screen,
                check ? 0.27 : 0.09,
                row,
                i === 2 ? 0.2 + phase * 0.055 : 0.57 - i * 0.08,
                0.12
              ),
              ink
            );
          }
        }
      }
      if (!keyboard || mode === 'wait') continue;
      // Offset the left and right hand by one key in a six-beat typing cycle.
      for (const [i, x] of [0.14, 0.62].entries()) {
        const y = phase === i * 2 ? 0.15 : 0.43;
        mark(inset(keyboard, x, y, 0.24, 0.52), 0x332f48);
        mark(inset(keyboard, x + 0.04, y, 0.16, 0.32), 0xf1bc8b);
        mark(inset(keyboard, x + 0.03, y + 0.35, 0.19, 0.24), 0x90a3c8);
      }
    }
    beat++;
  }
  const stop = () => {
    timer?.remove(false);
    timer = undefined;
  };
  scene.events.once('shutdown', stop);
  return (states: State[], settled: (state: State) => boolean) => {
    const live = states.find((s) => s.visit);
    if (!live && !pixels) return;
    load = live?.workload ?? 0;
    active = [];
    for (const state of states) {
      if (!state.deskMode || !settled(state)) continue;
      const target =
        state.visit?.interaction?.objectId ??
        map.agents.find((a) => a.id === state.agentId)?.runtime?.targetObjectId;
      const desk = target && desks.get(target);
      if (desk) active.push({ desk, mode: state.deskMode });
    }
    if (!live || (!active.length && !racks.length)) {
      stop();
      pixels?.clear();
      return;
    }
    pixels ??= scene.add.graphics().setDepth(26.5);
    const still =
      live.visit?.reducedMotion ||
      (!load && active.every((a) => a.mode === 'wait'));
    if (still) {
      stop();
      beat = 0;
    }
    paint();
    if (!still && !timer)
      timer = scene.time.addEvent({ delay: 195, loop: true, callback: paint });
  };
}
