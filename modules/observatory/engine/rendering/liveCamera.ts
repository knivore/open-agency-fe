import type Phaser from 'phaser';
import type { ObservatoryMap } from '../world/layoutTypes';
import { pointInGridRect } from '../world/grid';
import type { ObservatoryRenderedOfficeMap } from './officeMapRenderer';
import { cameraGeometry, readFocus, type Focus, type Point, type View } from './liveCameraGeometry';
import { cameraInput } from './liveCameraInput';
import { flightAt, type StairFlight } from '../world/stairs';
import { drawFlight } from './stairArtwork';

export function readPreference(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Browsing without storage is supported. */
  }
}

type Hooks = {
  inspect: (agentId?: string) => void;
  changeFloor: (step: number) => void;
  takeStairs?: (flight: StairFlight, zoom: number) => void;
  toggleDirector?: () => void;
};

export class LiveCamera {
  private focus: Focus;
  private view?: View;
  private redraw?: (snap: boolean) => void;
  private listeners = new Set<() => void>();
  private hooks?: Hooks;
  private dots = new Map<string, Point>();
  markers = () => this.dots;
  settledTile?: ObservatoryRenderedOfficeMap['settledTile'];
  landingFree?: ObservatoryRenderedOfficeMap['landingFree'];

  connect(hooks: Hooks) {
    this.hooks = hooks;
    return () => {
      if (this.hooks === hooks) this.hooks = undefined;
    };
  }

  constructor(
    private key: string,
    private compact: boolean,
    defaultRoom: string | undefined,
    rooms: string[]
  ) {
    const saved = readFocus(readPreference(key));
    this.focus =
      saved && (saved.kind !== 'room' || rooms.includes(saved.id))
        ? saved
        : compact && defaultRoom
          ? { kind: 'room', id: defaultRoom }
          : { kind: 'floor' };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  current = () => this.focus;
  viewport = () => this.view;
  private notify() {
    this.listeners.forEach((fn) => fn());
  }
  private save = () => remember(this.key, JSON.stringify(this.focus));

  // Explicit choices from the roster travel one way. Only canvas gestures need to
  // send a selection back, so a run link keeps its workflow/approval context.
  go(focus: Focus, fromRoster = false, transient = false) {
    this.focus = focus;
    this.redraw?.(false);
    this.notify();
    if (!transient) this.save();
    if (!fromRoster) {
      this.hooks?.inspect(focus.kind === 'agent' ? focus.id : undefined);
    }
  }

  attach(
    scene: Phaser.Scene,
    map: ObservatoryMap,
    tile: number,
    renderer: ObservatoryRenderedOfficeMap
  ) {
    const camera = scene.cameras.main;
    this.settledTile = renderer.settledTile;
    this.landingFree = renderer.landingFree;
    const element = scene.game.canvas.parentElement!;
    element.dataset.floor = map.id;
    const flights = map.stairs ?? [];
    const artwork = flights.map((flight) => drawFlight(scene, flight, tile));
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Each canvas owns its own Phaser game. Pause decorative sprites and
    // idle loops as well as disabling camera interpolation and walking.
    const syncMotion = () => (motion.matches ? scene.anims.pauseAll() : scene.anims.resumeAll());
    syncMotion();
    motion.addEventListener('change', syncMotion);
    let geometry = cameraGeometry(map.size, camera);
    let shown = geometry.view(geometry.floor);
    const stairsAt = (x: number, y: number) =>
      flightAt(flights, { x, y }, Math.min(0.45, 3 / (geometry.fit * shown.zoom)));
    let target = shown;
    let animating = false;
    const resolve = () => {
      const focus = this.focus;
      if (focus.kind === 'free') return geometry.view(focus.pose);
      if (focus.kind === 'room') {
        const room = map.rooms.find((r) => r.id === focus.id);
        if (room) return geometry.room(room.bounds);
      }
      if (focus.kind === 'agent') {
        const p = renderer.agentFocus?.(focus.id);
        if (p) return geometry.view({ x: p.x / tile, y: p.y / tile, zoom: 3.1 });
      }
      return geometry.view(geometry.floor);
    };
    const paint = (view: View) => {
      shown = view;
      renderer.frameRoomLabels?.(view);
      camera.setZoom((geometry.fit * view.zoom) / tile);
      camera.setScroll(view.x * tile - camera.width / 2, view.y * tile - camera.height / 2);
      element.dataset.cameraZoom = view.zoom.toFixed(3);
      this.view = view;
      this.notify();
    };
    const redraw = (snap: boolean) => {
      const id = this.focus.kind === 'agent' ? this.focus.id : null;
      if (renderer.getSelectedAgentId() !== id) renderer.selectAgent(id);
      target = resolve();
      element.dataset.cameraMode = this.focus.kind;
      animating = !snap && !motion.matches;
      if (!animating) paint(target);
    };
    const resize = () => {
      geometry = cameraGeometry(map.size, camera);
      redraw(true);
    };
    // The mini-map needs moving positions, but should not re-render at game frame rate.
    let lastSample = -Infinity;
    const update = (time: number, delta: number) => {
      // Sprites keep moving even when the camera and mini-map are stationary.
      renderer.arrangeAgentLabels?.();
      if (!this.compact && time - lastSample > 100) {
        lastSample = time;
        const dots = new Map<string, Point>();
        let changed = false;
        for (const agent of map.agents) {
          const pos = renderer.agentFocus?.(agent.id);
          if (!pos) continue;
          const point = { x: pos.x / tile, y: pos.y / tile };
          const old = this.dots.get(agent.id);
          if (old?.x !== point.x || old.y !== point.y) changed = true;
          dots.set(agent.id, point);
        }
        if (changed || dots.size !== this.dots.size) {
          this.dots = dots;
          this.notify();
        }
      }
      if (this.focus.kind === 'agent') {
        if (renderer.getSelectedAgentId() !== this.focus.id) renderer.selectAgent(this.focus.id);
        target = resolve();
        if (target.x !== shown.x || target.y !== shown.y || target.zoom !== shown.zoom)
          animating = true;
      }
      if (!animating) return;
      const amount = 1 - Math.exp(-delta / 65);
      const dx = target.x - shown.x,
        dy = target.y - shown.y,
        dz = target.zoom - shown.zoom;
      if (motion.matches || Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 0.005) {
        animating = false;
        paint(target);
      } else
        paint(
          geometry.view({
            x: shown.x + dx * amount,
            y: shown.y + dy * amount,
            zoom: shown.zoom + dz * amount,
          })
        );
    };
    const tap = (at: Point) => {
      const x = shown.x + at.x * shown.width,
        y = shown.y + at.y * shown.height;
      const stair = stairsAt(x, y);
      if (stair) {
        this.hooks?.takeStairs?.(stair, shown.zoom);
        return;
      }
      const id = renderer.agentAt?.({ x: x * tile, y: y * tile });
      if (id && !(this.focus.kind === 'agent' && this.focus.id === id)) {
        this.go({ kind: 'agent', id });
        return;
      }
      const point = { x: Math.floor(x), y: Math.floor(y) };
      const room = map.rooms.find((r) => pointInGridRect(point, r.bounds));
      this.go(
        room && !(this.focus.kind === 'room' && this.focus.id === room.id)
          ? { kind: 'room', id: room.id }
          : { kind: 'floor' }
      );
    };
    const gesture = (from: Point, to: Point, factor: number) => {
      const { x, y, zoom } = geometry.gesture(shown, from, to, factor);
      if (this.focus.kind !== 'free') this.hooks?.inspect();
      this.focus = zoom === 1 ? { kind: 'floor' } : { kind: 'free', pose: { x, y, zoom } };
      redraw(true);
    };

    camera.removeBounds();
    this.redraw = redraw;
    redraw(true);
    const unsubscribe = cameraInput(
      element,
      {
        tap,
        gesture,
        save: this.save,
        home: () => this.go({ kind: 'floor' }),
        changeFloor: (step) => this.hooks?.changeFloor(step),
        toggleDirector: () => this.hooks?.toggleDirector?.(),
      },
      this.compact
    );
    const events = scene.events;
    const hover = (event: PointerEvent) => {
      const r = scene.game.canvas.getBoundingClientRect();
      const stair =
        event.type === 'pointermove' &&
        !event.buttons &&
        stairsAt(
          shown.x + ((event.clientX - r.left) / r.width - 0.5) * shown.width,
          shown.y + ((event.clientY - r.top) / r.height - 0.5) * shown.height
        );
      element.style.cursor = stair ? 'pointer' : '';
      artwork.forEach((art, i) => art.setAlpha(stair === flights[i] ? 0.84 : 1));
    };
    element.addEventListener('pointermove', hover);
    element.addEventListener('pointerleave', hover);
    events.on('postupdate', update);
    scene.scale.on('resize', resize);
    const scale = scene.scale;
    return () => {
      unsubscribe();
      element.removeEventListener('pointermove', hover);
      element.removeEventListener('pointerleave', hover);
      element.style.cursor = '';
      motion.removeEventListener('change', syncMotion);
      events.off('postupdate', update);
      scale.off('resize', resize);
      if (this.redraw === redraw) this.redraw = undefined;
      if (this.settledTile === renderer.settledTile) this.settledTile = undefined;
      if (this.landingFree === renderer.landingFree) this.landingFree = undefined;
    };
  }
}
