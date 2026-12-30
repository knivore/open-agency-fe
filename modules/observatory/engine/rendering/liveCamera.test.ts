import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveCamera } from './liveCamera';
import { cameraInput } from './liveCameraInput';

afterEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});

describe('live view choices', () => {
  const make = (dashboard: boolean) =>
    new LiveCamera(dashboard ? 'workspace' : 'full', dashboard, 'lab', ['lab', 'pantry']);
  it('starts close on the dashboard and remembers each surface independently', () => {
    const widget = make(true);
    expect(widget.current()).toEqual({ kind: 'room', id: 'lab' });
    widget.go({ kind: 'room', id: 'pantry' });
    const full = make(false);
    expect(full.current()).toEqual({ kind: 'floor' });
    full.go({ kind: 'agent', id: 'robin' });
    expect(make(true).current()).toEqual({ kind: 'room', id: 'pantry' });
    expect(make(false).current()).toEqual({ kind: 'agent', id: 'robin' });
  });

  it('can delegate tracking to the roster without restoring a reassigned sprite', () => {
    localStorage.setItem('floor', JSON.stringify({ kind: 'agent', id: 'seat-1' }));
    const viewer = () => new LiveCamera('floor', false, undefined, [], { rosterTracking: true });
    expect(viewer().current()).toEqual({ kind: 'floor' });
    const camera = viewer();
    camera.go({ kind: 'free', pose: { x: 12, y: 6, zoom: 2 } });
    camera.go({ kind: 'agent', id: 'seat-2' });
    expect(viewer().current()).toEqual({ kind: 'free', pose: { x: 12, y: 6, zoom: 2 } });
  });

  it('ignores a deleted room and allows live input when storage is unavailable', () => {
    localStorage.setItem('workspace', JSON.stringify({ kind: 'room', id: 'deleted' }));
    expect(make(true).current()).toEqual({ kind: 'room', id: 'lab' });
    const getter = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('Storage blocked');
    });
    try {
      const camera = make(true);
      camera.go({ kind: 'floor' });
      expect(camera.current()).toEqual({ kind: 'floor' });
    } finally {
      getter.mockRestore();
    }
  });

  it('preserves the run selection while following the agent chosen in the roster', () => {
    const camera = make(false);
    const inspect = vi.fn();
    const disconnect = camera.connect({ inspect, changeFloor: vi.fn() });
    camera.go({ kind: 'agent', id: 'agent1' }, true);
    expect(inspect).not.toHaveBeenCalled();
    camera.go({ kind: 'agent', id: 'agent2' });
    expect(inspect).toHaveBeenCalledWith('agent2');
    disconnect();
    camera.go({ kind: 'floor' });
    expect(inspect).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    'picks a visible item before the room and clears it on navigation (compact %s)',
    (compact) => {
      const camera = make(compact);
      const inspectObject = vi.fn();
      const inspect = vi.fn();
      camera.connect({ inspectObject, inspect, changeFloor: vi.fn() });
      const element = document.createElement('div');
      const canvas = element.appendChild(document.createElement('canvas'));
      element.setPointerCapture = vi.fn();
      element.getBoundingClientRect = canvas.getBoundingClientRect = () =>
        new DOMRect(0, 0, 600, 400);
      const events = { on: vi.fn(), off: vi.fn() };
      const scene = {
        game: { canvas },
        events,
        scale: events,
        cameras: {
          main: {
            width: 600,
            height: 400,
            setZoom: vi.fn(),
            setScroll: vi.fn(),
            removeBounds: vi.fn(),
          },
        },
        anims: { pauseAll: vi.fn() },
      };
      const floor = {
        id: 'main',
        agents: [{ id: 'robin' }],
        size: { width: 30, height: 20 },
        rooms: [{ id: 'lab', bounds: { x: 4, y: 4, width: 12, height: 12 } }],
      };
      let selected: string | null = null;
      let following: string | null = null;
      const renderer = {
        // The sprite overlaps the wall while its feet stay in the corridor.
        agentFocus: () => ({ x: 240, y: 230 }),
        agentGroundPosition: vi.fn(() => ({ x: 240, y: 264 })),
        pickAt: vi.fn().mockReturnValue({ kind: 'object', id: 'monitor' }),
        hoverAt: vi.fn().mockReturnValue(true),
        getSelectedAgentId: () => following,
        selectAgent: (id: string | null) => {
          following = id;
        },
        getSelectedObjectId: () => selected,
        selectObject: (id: string | null) => {
          selected = id;
          following = null;
        },
        getSelectedObjectBounds: () => ({ x: 480, y: 480, width: 48, height: 48 }),
      };
      const motion = { matches: true };
      vi.stubGlobal('matchMedia', () => ({
        get matches() {
          return motion.matches;
        },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      camera.go({ kind: 'floor' });
      const detach = camera.attach(scene as never, floor as never, 48, renderer as never);
      try {
        for (const type of ['pointermove', 'pointerdown', 'pointerup']) {
          element.dispatchEvent(new MouseEvent(type, { clientX: 210, clientY: 210 }));
        }
        expect(renderer.hoverAt).toHaveBeenCalledWith({ x: 504, y: 504 });
        expect(renderer.pickAt).toHaveBeenCalledWith({ x: 504, y: 504 });
        expect(inspectObject).toHaveBeenCalledWith('monitor');
        expect(camera.currentObject()).toBe('monitor');
        expect(selected).toBe('monitor');
        expect(camera.viewport()?.zoom).toBe(3);
        camera.zoomBy(2);
        expect(camera.viewport()?.zoom).toBe(5);
        expect(camera.currentObject()).toBeNull();
        expect(selected).toBeNull();
        camera.go({ kind: 'agent', id: 'robin' });
        expect(following).toBe('robin');
        camera.selectObject('lamp');
        expect(following).toBeNull();
        expect(selected).toBe('lamp');
        camera.selectObject(null);
        expect(following).toBeNull();
        expect(camera.current().kind).toBe('free');
        expect(make(compact).current()).toEqual(camera.current());
        camera.selectObject('lamp');
        camera.go({ kind: 'room', id: 'lab' });
        expect(selected).toBeNull();
        expect(camera.currentObject()).toBeNull();
        camera.go({ kind: 'floor' });
        motion.matches = false;
        const frame = events.on.mock.calls.find(([name]) => name === 'postupdate')![1];
        camera.selectObject('lamp');
        frame(160, 160);
        expect(camera.viewport()?.zoom).toBeCloseTo(Math.sqrt(3));
        expect(camera.markers().get('robin')).toEqual({ x: 5, y: 5.5 });
        renderer.agentGroundPosition.mockReturnValue({ x: 264, y: 264 });
        // Selecting again mid-flight must start at the displayed frame, not the prior target.
        camera.go({ kind: 'floor' });
        frame(240, 80);
        expect(camera.viewport()!.zoom).toBeLessThan(Math.sqrt(3));
        expect(camera.viewport()!.zoom).toBeGreaterThan(1);
        frame(480, 240);
        expect(camera.overview()?.zoom).toBe(1);
        frame(780, 300);
        expect(camera.markers().get('robin')).toEqual({ x: 5.5, y: 5.5 });
      } finally {
        detach();
        vi.unstubAllGlobals();
      }
    }
  );
});

describe('camera input', () => {
  function setup() {
    const element = document.createElement('div');
    document.body.appendChild(element);
    element.tabIndex = 0;
    element.setPointerCapture = vi.fn();
    element.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
    const commands = {
      tap: vi.fn(),
      doubleTap: vi.fn(),
      gesture: vi.fn(),
      save: vi.fn(),
      home: vi.fn(),
      changeFloor: vi.fn(),
    };
    const detach = cameraInput(element, commands, true);
    function pointer(type: string, id: number, x: number, pointerType = 'mouse') {
      const event = new MouseEvent(type, { clientX: x, clientY: 200 });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      Object.defineProperty(event, 'pointerId', { value: id });
      element.dispatchEvent(event);
    }
    return { commands, element, detach, pointer };
  }
  it('resolves touch doubles once and cancels pending taps on pinch and detach', () => {
    vi.useFakeTimers();
    const {commands,pointer,detach}=setup();
    const tap=()=>{pointer('pointerdown',1,300,'touch');pointer('pointerup',1,300,'touch');};
    try {
      tap();
      tap();
      expect(commands.doubleTap).toHaveBeenCalledWith({x:0,y:0});
      expect(commands.tap).not.toHaveBeenCalled();
      tap();
      vi.advanceTimersByTime(360);
      expect(commands.tap).toHaveBeenCalledOnce();
      tap();
      pointer('pointerdown',1,300,'touch');
      pointer('pointerdown',2,500,'touch');
      pointer('pointerup',1,300,'touch');
      pointer('pointerup',2,500,'touch');
      vi.advanceTimersByTime(360);
      tap();
      detach();
      vi.advanceTimersByTime(360);
      expect(commands.tap).toHaveBeenCalledOnce();
    } finally { detach(); vi.useRealTimers(); }
  });
  it('leaves page scrolling available until focus and detaches on a floor change', () => {
    const { commands, element, detach } = setup();
    const wheel = () =>
      element.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, cancelable: true }));
    expect(wheel()).toBe(true);
    element.focus();
    expect(wheel()).toBe(false);
    expect(commands.gesture).toHaveBeenCalledOnce();
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp' }));
    expect(commands.changeFloor).toHaveBeenCalledWith(1);
    detach();
    expect(wheel()).toBe(true);
  });
  it('distinguishes a tap, a pan and a pinch without selecting the release tile', () => {
    const { commands, pointer, detach } = setup();
    pointer('pointerdown', 1, 300);
    pointer('pointerup', 1, 301);
    expect(commands.tap).toHaveBeenCalledWith({ x: 0, y: 0 });
    pointer('pointerdown', 1, 300);
    pointer('pointermove', 1, 390);
    pointer('pointerup', 1, 390);
    pointer('pointerdown', 1, 200);
    pointer('pointerdown', 2, 400);
    pointer('pointermove', 2, 500);
    pointer('pointerup', 1, 200);
    pointer('pointerup', 2, 500);
    expect(commands.gesture).toHaveBeenCalledTimes(2);
    expect(commands.gesture.mock.calls[1][2]).toBeCloseTo(1.5);
    expect(commands.save).toHaveBeenCalledTimes(2);
    expect(commands.tap).toHaveBeenCalledOnce();
    detach();
  });
});

it('never saves an automatic handoff or resurrects it after a manual view', () => {
  const make = () => new LiveCamera('manual', false, 'lab', ['lab', 'pantry']);
  const camera = make();
  camera.go({ kind: 'room', id: 'pantry' });
  camera.go({ kind: 'agent', id: 'robin', shot: 'handoff', peer: 'pat' });
  expect(make().current()).toEqual({ kind: 'room', id: 'pantry' });
  camera.go({ kind: 'agent', id: 'robin' });
  expect(make().current()).toEqual({ kind: 'agent', id: 'robin' });
});
