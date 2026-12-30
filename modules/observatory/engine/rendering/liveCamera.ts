import type Phaser from 'phaser';
import type { ObservatoryMap } from '../world/layoutTypes';
import { pointInRoom } from '../world/roomShape';
import type { ObservatoryRenderedOfficeMap } from './officeMapRenderer';
import {
  cameraGeometry,
  readFocus,
  type Focus,
  type Point,
  type View,
} from './liveCameraGeometry';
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
  onCanvasTap?: () => void;
  activate?: (hit: { kind: 'agent' | 'object'; id: string }) => boolean;
  inspect: (agentId?: string) => void;
  inspectObject?: (id: string) => void;
  changeFloor: (step: number) => void;
  takeStairs?: (flight: StairFlight, zoom: number) => void;
  toggleDirector?: () => void;
};

export class LiveCamera {
  private focus: Focus;
  private objectId: string | null = null;
  private view?: View;
  private mapView?: View;
  overview = () => this.mapView;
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
    rooms: string[],
    private options: { rosterTracking?: boolean } = {}
  ) {
    const saved = readFocus(readPreference(key));
    this.focus =
      saved &&
      !(options.rosterTracking && saved.kind === 'agent') &&
      (saved.kind !== 'room' || rooms.includes(saved.id))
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
  currentObject = () => this.objectId;
  viewport = () => this.view;
  private notify() {
    this.listeners.forEach((fn) => fn());
  }
  private save = () => {
    // A seat sprite can be reassigned. Workspace restores a stable person/run
    // through the roster and keeps the most recent manual camera pose here.
    if (
      this.focus.kind === 'agent' &&
      (this.focus.shot || this.options.rosterTracking)
    )
      return;
    remember(this.key, JSON.stringify(this.focus));
  };

  // Explicit choices from the roster travel one way. Only canvas gestures need to
  // send a selection back, so a run link keeps its workflow/approval context.
  go(focus: Focus, fromRoster = false, transient = false) {
    this.objectId = null;
    this.focus = focus;
    this.redraw?.(false);
    this.notify();
    if (!transient) this.save();
    if (!fromRoster) {
      this.hooks?.inspect(focus.kind === 'agent' ? focus.id : undefined);
    }
  }

  // Furniture inspection is transient. Keep saved views independent of layout edits.
  selectObject(id: string | null) {
    this.objectId = id;
    // Stop following even when the user chooses an item before Phaser attaches.
    // Save just the view so returning to this floor cannot revive an old follow.
    if (id && this.focus.kind === 'agent') this.focus = { kind: 'floor' };
    this.redraw?.(false);
    if (id) this.save();
    this.notify();
    if (id) this.hooks?.inspectObject?.(id);
    else this.hooks?.inspect();
  }

  zoomBy(factor: number) {
    if (!this.view || !Number.isFinite(factor) || factor <= 0) return;
    const { x, y, zoom } =
      this.focus.kind === 'free' ? this.focus.pose : this.view;
    const next = Math.min(5, Math.max(1, zoom * factor));
    this.go(
      next === 1
        ? { kind: 'floor' }
        : { kind: 'free', pose: { x, y, zoom: next } }
    );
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
    const syncMotion = () =>
      motion.matches ? scene.anims.pauseAll() : scene.anims.resumeAll();
    syncMotion();
    motion.addEventListener('change', syncMotion);
    let geometry = cameraGeometry(map.size, camera);
    let shown = geometry.view(geometry.floor);
    const stairsAt = (x: number, y: number) =>
      flightAt(
        flights,
        { x, y },
        Math.min(0.45, 3 / (geometry.fit * shown.zoom))
      );
    let target = shown;
    let animating = false;
    let transition:
      | { from: View; elapsed: number; duration: number }
      | undefined;
    let lastOverview = -Infinity;
    const resolve = () => {
      const focus = this.focus;
      if (focus.kind === 'free') return geometry.view(focus.pose);
      if (focus.kind === 'room') {
        const room = map.rooms.find((r) => r.id === focus.id);
        if (room) return geometry.room(room.bounds);
      }
      if (focus.kind === 'agent') {
        const p = renderer.agentFocus?.(focus.id);
        const other = focus.peer && renderer.agentFocus?.(focus.peer);
        if (p)
          return geometry.subject(
            { x: p.x / tile, y: p.y / tile },
            focus.shot,
            other ? { x: other.x / tile, y: other.y / tile } : undefined
          );
      }
      return geometry.view(geometry.floor);
    };
    const paint = (view: View) => {
      shown = view;
      renderer.frameRoomLabels?.(view);
      camera.setZoom((geometry.fit * view.zoom) / tile);
      camera.setScroll(
        view.x * tile - camera.width / 2,
        view.y * tile - camera.height / 2
      );
      element.dataset.cameraZoom = view.zoom.toFixed(3);
      this.view = view;
      // The web map only needs a sampled viewport during camera animation.
      // Keep the final frame exact for bookmarks and keyboard navigation.
      const now = performance.now();
      if (!animating || now - lastOverview >= 60) {
        this.mapView = view;
        lastOverview = now;
        this.notify();
      }
    };
    const redraw = (snap: boolean) => {
      renderer.hoverAt(null);
      if (renderer.getSelectedObjectId() !== this.objectId)
        renderer.selectObject(this.objectId);
      const bounds = this.objectId && renderer.getSelectedObjectBounds();
      if (bounds) {
        const { x, y, zoom } = geometry.room({
          x: bounds.x / tile,
          y: bounds.y / tile,
          width: bounds.width / tile,
          height: bounds.height / tile,
        });
        this.focus = {
          kind: 'free',
          pose: { x, y, zoom: Math.min(zoom, Math.max(3, shown.zoom)) },
        };
      }
      const id = this.focus.kind === 'agent' ? this.focus.id : null;
      if (renderer.getSelectedAgentId() !== id) renderer.selectAgent(id);
      target = resolve();
      element.dataset.cameraMode = this.focus.kind;
      animating = !snap && !motion.matches;
      const directed = this.focus.kind === 'agent' && this.focus.shot;
      transition = animating
        ? {
            from: shown,
            elapsed: 0,
            duration: directed ? geometry.duration(shown, target) : 320,
          }
        : undefined;
      if (!animating) paint(target);
    };
    const resize = () => {
      geometry = cameraGeometry(map.size, camera);
      redraw(true);
    };
    // The mini-map needs moving positions, but should not re-render at game frame rate.
    let lastSample = -Infinity;
    let hoverPoint: Point | undefined;
    let lastHover = -Infinity;
    const update = (time: number, delta: number) => {
      // Sprites keep moving even when the camera and mini-map are stationary.
      renderer.arrangeAgentLabels?.();
      // A walking agent can enter or leave a stationary pointer's hit area.
      if (hoverPoint && time - lastHover >= 80) {
        lastHover = time;
        refreshHover();
      }
      if (time - lastSample >= (this.compact ? 500 : 100)) {
        lastSample = time;
        const dots = new Map<string, Point>();
        let changed = false;
        for (const agent of map.agents) {
          // A walk along the north wall puts the sprite's head in the room above.
          // The mini-map and room history track the walker's feet through the doorway.
          const pos = renderer.agentGroundPosition(agent.id);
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
        if (renderer.getSelectedAgentId() !== this.focus.id)
          renderer.selectAgent(this.focus.id);
        target = resolve();
        if (
          target.x !== shown.x ||
          target.y !== shown.y ||
          target.zoom !== shown.zoom
        )
          animating = true;
      }
      if (!animating) return;
      // Ease a deliberate jump from the current frame, including when the user
      // retargets mid-flight. Continue tracking moving sprites with a short lag.
      if (transition) {
        const { from } = transition;
        transition.elapsed += delta;
        const t = Math.min(1, transition.elapsed / transition.duration);
        if (motion.matches || t === 1) {
          transition = undefined;
          animating = false;
          paint(target);
        } else {
          const blend = t * t * (3 - 2 * t);
          paint(
            geometry.view({
              x: from.x + (target.x - from.x) * blend,
              y: from.y + (target.y - from.y) * blend,
              zoom: from.zoom * Math.pow(target.zoom / from.zoom, blend),
            })
          );
        }
        return;
      }
      const amount = 1 - Math.exp(-delta / 65);
      const dx = target.x - shown.x,
        dy = target.y - shown.y,
        dz = target.zoom - shown.zoom;
      if (
        motion.matches ||
        Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 0.005
      ) {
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
      // Directory picks share the selection methods below but should keep Browse open.
      this.hooks?.onCanvasTap?.();
      const x = shown.x + at.x * shown.width,
        y = shown.y + at.y * shown.height;
      const stair = stairsAt(x, y);
      if (stair) {
        this.hooks?.takeStairs?.(stair, shown.zoom);
        return;
      }
      const hit = renderer.pickAt({ x: x * tile, y: y * tile });
      // Only explicit taps activate a shortcut. Following someone or restoring
      // a saved camera must never open a conversation.
      if (hit && this.hooks?.activate?.(hit)) return;
      if (hit?.kind === 'agent') {
        this.go({ kind: 'agent', id: hit.id });
        return;
      }
      if (hit?.kind === 'object') {
        this.selectObject(hit.id);
        return;
      }
      const point = { x: Math.floor(x), y: Math.floor(y) };
      const room = map.rooms.find((r) => pointInRoom(point, r));
      this.go(
        room && !(this.focus.kind === 'room' && this.focus.id === room.id)
          ? { kind: 'room', id: room.id }
          : { kind: 'floor' }
      );
    };
    const doubleTap = (at: Point) => {
      const x = shown.x + at.x * shown.width,
        y = shown.y + at.y * shown.height;
      const room = map.rooms.find((r) =>
        pointInRoom({ x: Math.floor(x), y: Math.floor(y) }, r)
      );
      // A room gesture also works over its furniture, without first opening
      // the item inspector or toggling a second tap back to the floor.
      if (!room || stairsAt(x, y)) return tap(at);
      this.go({ kind: 'room', id: room.id });
      this.hooks?.onCanvasTap?.();
    };
    const gesture = (from: Point, to: Point, factor: number) => {
      const next = geometry.gesture(shown, from, to, factor);
      const { x, y } = next;
      const zoom = factor < 1 && next.zoom < 1.075 ? 1 : next.zoom;
      if (zoom === 1 && factor < 1) this.hooks?.onCanvasTap?.();
      const dismiss = this.objectId || this.focus.kind !== 'free';
      this.objectId = null;
      this.focus =
        zoom === 1 ? { kind: 'floor' } : { kind: 'free', pose: { x, y, zoom } };
      if (dismiss) this.hooks?.inspect();
      redraw(true);
    };

    camera.removeBounds();
    this.redraw = redraw;
    redraw(true);
    const unsubscribe = cameraInput(
      element,
      {
        tap,
        doubleTap: this.options.rosterTracking ? doubleTap : undefined,
        gesture,
        save: this.save,
        home: () => this.go({ kind: 'floor' }),
        changeFloor: (step) => this.hooks?.changeFloor(step),
        toggleDirector: () => this.hooks?.toggleDirector?.(),
      },
      this.compact
    );
    const events = scene.events;
    function refreshHover() {
      const x = shown.x + (hoverPoint?.x ?? 0) * shown.width;
      const y = shown.y + (hoverPoint?.y ?? 0) * shown.height;
      const stair = hoverPoint && stairsAt(x, y);
      const hovered = renderer.hoverAt(
        hoverPoint && !stair ? { x: x * tile, y: y * tile } : null
      );
      element.style.cursor = stair || hovered ? 'pointer' : '';
      artwork.forEach((art, i) =>
        art.setAlpha(stair === flights[i] ? 0.84 : 1)
      );
    }
    const hover = (event: PointerEvent) => {
      hoverPoint = undefined;
      if (
        event.type === 'pointermove' &&
        !event.buttons &&
        event.pointerType !== 'touch'
      ) {
        const r = scene.game.canvas.getBoundingClientRect();
        hoverPoint = {
          x: (event.clientX - r.left) / r.width - 0.5,
          y: (event.clientY - r.top) / r.height - 0.5,
        };
      }
      refreshHover();
    };
    element.addEventListener('pointerdown', hover);
    element.addEventListener('pointermove', hover);
    element.addEventListener('pointerleave', hover);
    events.on('postupdate', update);
    scene.scale.on('resize', resize);
    const scale = scene.scale;
    return () => {
      unsubscribe();
      element.removeEventListener('pointerdown', hover);
      element.removeEventListener('pointermove', hover);
      element.removeEventListener('pointerleave', hover);
      element.style.cursor = '';
      motion.removeEventListener('change', syncMotion);
      events.off('postupdate', update);
      scale.off('resize', resize);
      if (this.redraw === redraw) this.redraw = undefined;
      if (this.settledTile === renderer.settledTile)
        this.settledTile = undefined;
      if (this.landingFree === renderer.landingFree)
        this.landingFree = undefined;
    };
  }
}
