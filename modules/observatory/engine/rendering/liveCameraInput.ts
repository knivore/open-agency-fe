import type { Point } from './liveCameraGeometry';

type Commands = {
  gesture: (from: Point, to: Point, factor: number) => void;
  tap: (at: Point) => void;
  doubleTap?: (at: Point) => void;
  home: () => void;
  changeFloor: (step: number) => void;
  save: () => void;
  toggleDirector?: () => void;
};

type PointerCommands = Pick<Commands, 'gesture' | 'doubleTap'> & {
  tap: (point: Point, sprite?: Element) => void;
  save?: () => void;
};

// Both the indoor canvas and the outdoor SVG use the same movement threshold,
// pinch centre and wheel sensitivity. Capture the sprite before pointer capture
// redirects subsequent events to the camera.
export function cameraPointers(
  element: GlobalEventHandlers & Element & { focus: HTMLElement['focus'] },
  commands: PointerCommands,
  compact: boolean,
  signal: AbortSignal
) {
  let sprite: Element | undefined;
  const pointers = new Map<number, Point>();
  const local = (p: Point) => {
    const rect = element.getBoundingClientRect();
    return {
      x: (p.x - rect.left) / rect.width - 0.5,
      y: (p.y - rect.top) / rect.height - 0.5,
    };
  };
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  function contacts() {
    const [a, b] = pointers.values();
    return b
      ? {
          at: local({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
          span: Math.max(1, distance(a, b)),
        }
      : { at: local(a), span: 1 };
  }
  let dragging = false;
  let pending: { at: Point; point: Point; timer: number } | undefined;
  function clearTap() {
    if (pending) window.clearTimeout(pending.timer);
    pending = undefined;
  }
  // Only delay a touch on the world. Mouse, pen and keyboard are immediate.
  function touch(point: Point) {
    if (pending) {
      const first = pending;
      clearTap();
      if (distance(first.point, point) <= 24) {
        commands.doubleTap?.(first.at);
        return;
      }
      commands.tap(first.at);
    }
    const at = local(point);
    pending = {
      at,
      point,
      timer: window.setTimeout(() => {
        pending = undefined;
        commands.tap(at);
      }, 275),
    };
  }
  signal.addEventListener('abort', clearTap, { once: true });
  element.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || pointers.size >= 2) return;
      sprite =
        e.target instanceof Element && e.target !== element
          ? e.target
          : undefined;
      element.focus({ preventScroll: true });
      element.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dragging = pointers.size > 1;
      if (dragging || e.pointerType !== 'touch') clearTap();
    },
    { signal }
  );
  element.addEventListener(
    'pointermove',
    (e) => {
      const previous = pointers.get(e.pointerId);
      const point = { x: e.clientX, y: e.clientY };
      if (!previous || (!dragging && distance(previous, point) < 5)) return;
      clearTap();
      dragging = true;
      const before = contacts();
      pointers.set(e.pointerId, point);
      const after = contacts();
      commands.gesture(before.at, after.at, after.span / before.span);
    },
    { signal }
  );
  const release = (e: PointerEvent) => {
    const start = pointers.get(e.pointerId);
    if (!start || !pointers.delete(e.pointerId) || pointers.size) return;
    if (dragging) commands.save?.();
    else if (
      e.type === 'pointerup' &&
      distance(start, { x: e.clientX, y: e.clientY }) < 5
    ) {
      if (e.pointerType === 'touch' && commands.doubleTap) touch(start);
      else if (sprite) commands.tap(local(start), sprite);
      else commands.tap(local(start));
    }
  };
  for (const name of [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
  ] as const)
    element.addEventListener(name, release, { signal });
  element.addEventListener(
    'wheel',
    (e) => {
      // Let the workspace scroll past the widget until the user engages it.
      if (compact && !e.ctrlKey && document.activeElement !== element) return;
      e.preventDefault();
      const at = local({ x: e.clientX, y: e.clientY });
      const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16);
      commands.gesture(
        at,
        at,
        Math.exp(
          -Math.max(-0.45, Math.min(0.45, delta * (e.ctrlKey ? 0.009 : 0.002)))
        )
      );
      commands.save?.();
    },
    { passive: false, signal }
  );
}

export function cameraInput(
  element: HTMLElement,
  commands: Commands,
  compact: boolean
) {
  const controller = new AbortController();
  const { signal } = controller;
  const center = { x: 0, y: 0 };
  cameraPointers(element, commands, compact, signal);
  element.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const step = 0.13;
      switch (e.key) {
        case 'ArrowLeft':
          commands.gesture(center, { x: step, y: 0 }, 1);
          break;
        case 'ArrowRight':
          commands.gesture(center, { x: -step, y: 0 }, 1);
          break;
        case 'ArrowUp':
          commands.gesture(center, { x: 0, y: step }, 1);
          break;
        case 'ArrowDown':
          commands.gesture(center, { x: 0, y: -step }, 1);
          break;
        case '=':
        case '+':
          commands.gesture(center, center, 1.25);
          break;
        case '-':
          commands.gesture(center, center, 0.8);
          break;
        case 'd':
        case 'D':
          if (!e.repeat) commands.toggleDirector?.();
          e.preventDefault();
          return;
        case 'PageUp':
        case 'PageDown':
          e.preventDefault();
          commands.changeFloor(e.key === 'PageUp' ? 1 : -1);
          return;
        case 'Escape':
        case 'Home':
          commands.home();
          break;
        default:
          return;
      }
      e.preventDefault();
      commands.save();
    },
    { signal }
  );
  return () => controller.abort();
}
