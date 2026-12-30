import type Phaser from 'phaser';
import { getOfficeAssets } from '../engine/assets/moduleFullAssetRegistry';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';
import type { ObservatoryAgent, ObservatoryMap } from '../engine/world/layoutTypes';
import {
  gridToWorldCenter,
  worldToGrid,
  type ObservatoryGridPoint as Point,
} from '../engine/world/grid';
import { isObservatoryGridWalkable } from '../engine/rendering/agentBehaviorTargets';
import { stage, type Stage } from './stage';
import { same } from './itinerary';
import { checkStride } from './journeyChecks';

const assets = getOfficeAssets();
export const actor = (position: Point, second = false): ObservatoryAgent => ({
  id: second ? 'B' : 'A',
  name: '',
  status: 'idle',
  assetId: second ? 'human:byte' : 'human:atlas',
  position,
});
export const move = (agent: ObservatoryAgent, point: Point): State => ({
  agentId: agent.id,
  targetPoint: point,
  action: 'idle',
  movementKey: agent.id + '@' + point.x + ',' + point.y,
  visit: { purpose: 'visit', reducedMotion: false },
});

export async function rehearse(floor: ObservatoryMap, tile: number, agents: ObservatoryAgent[]) {
  const map = { ...floor, agents, visitorAssetIds: ['human:atlas', 'human:byte'] };
  const context = await stage(map, tile, true);
  const { office, scene, engine, game } = context;
  // Phaser's tween manager normally uses wall time independently of the game
  // clock. Advance both on the same fixed step, only painting sampled frames.
  const dt = 60;
  let time = 0;
  scene.tweens.getDelta = () => dt;
  function tick(n = 1) {
    for (let k = 0; k < n; k++) game.headlessStep((time += dt), dt);
  }
  function paint() {
    for (const node of scene.children.list)
      if (node instanceof engine.GameObjects.Text) node.setVisible(false);
    game.renderer.preRender();
    game.scene.render(game.renderer);
    game.renderer.postRender();
  }
  function sprite(agent: ObservatoryAgent) {
    const item = scene.children.list.find(
      (item): item is Phaser.GameObjects.Sprite =>
        item instanceof engine.GameObjects.Sprite && item.texture.key === agent.assetId
    );
    if (!item?.visible) throw Error('Missing actor ' + agent.id);
    return item;
  }
  function ground(id: string) {
    const p = office.agentGroundPosition(id);
    if (!p) throw Error('Agent lost ' + id);
    return { ...p };
  }
  // Retry at simulation pulses so a temporarily reserved corridor can clear.
  function walk(
    states: State[],
    onStep?: (positions: Point[], tick: number) => void,
    apply: (states: State[]) => void = office.applyAgentVisualStates
  ) {
    const positions = () => states.map((s) => ground(s.agentId));
    let last = positions();
    let stalled = 0;
    for (let k = 0; k < 1400; k++) {
      if (k % 4 === 0) apply(states);
      tick();
      const current = positions();
      checkStride(last, current, tile);
      onStep?.(current, k);
      for (const [i, s] of states.entries()) {
        const p = worldToGrid(current[i], { tileSize: tile });
        // A seated sprite can extend beyond its logical tile. Validate every
        // stride at the grid centre and the actual contact on arrival.
        const point =
          office.settledTile(s.agentId) ??
          (same(current[i], gridToWorldCenter(p, { tileSize: tile })) ? p : undefined);
        if (point && !isObservatoryGridWalkable(map, point, assets))
          throw Error('Blocked tile ' + JSON.stringify(point));
      }
      if (states.every((s) => same(office.settledTile(s.agentId), s.targetPoint!))) return k + 1;
      stalled = current.every((p, i) => same(last[i], p)) ? stalled + 1 : 0;
      if (stalled > 24) break;
      last = current;
    }
    throw Error(
      'Stalled route ' + JSON.stringify({ last, targets: states.map((s) => s.targetPoint) })
    );
  }
  function close() {
    // A stopped loop cannot process deferred destruction on its next RAF.
    game.destroy(true);
    game.headlessStep(time + dt, dt);
  }
  return { ...context, tick, walk, sprite, paint, ground, close };
}
export type Rehearsal = Awaited<ReturnType<typeof rehearse>>;

export const columns = 6;
export const side = 192;
export function strip(rows: number) {
  const canvas = document.createElement('canvas');
  canvas.width = side * columns;
  canvas.height = side * rows;
  const ctx = canvas.getContext('2d')!;
  const regions: { x: number; y: number; width: number; height: number; name: string }[] = [];
  function sample(
    stage: Pick<Stage, 'game'> & { paint: () => void },
    center: Point,
    label: string,
    span = side,
    index = regions.length
  ) {
    if (index >= rows * columns || regions[index]) throw Error('Motion strip overflow');
    const x = side * (index % columns),
      y = side * Math.floor(index / columns);
    stage.paint();
    const source = stage.game.canvas;
    const sx = Math.max(0, Math.min(source.width - span, Math.round(center.x - span / 2)));
    const sy = Math.max(0, Math.min(source.height - span, Math.round(center.y - span / 2)));
    ctx.drawImage(source, sx, sy, span, span, x, y, side, side);
    regions[index] = {
      x,
      y,
      width: side,
      height: side,
      name: 1 + Math.floor(index / columns) + ' · ' + label,
    };
  }
  return {
    sample,
    finish() {
      if (regions.filter(Boolean).length !== rows * columns) throw Error('Incomplete motion strip');
      return { regions, png: canvas.toDataURL('image/png') };
    },
  };
}
