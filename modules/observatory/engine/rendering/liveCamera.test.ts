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
      gesture: vi.fn(),
      save: vi.fn(),
      home: vi.fn(),
      changeFloor: vi.fn(),
    };
    const detach = cameraInput(element, commands, true);
    function pointer(type: string, id: number, x: number) {
      const event = new MouseEvent(type, { clientX: x, clientY: 200 });
      Object.defineProperty(event, 'pointerId', { value: id });
      element.dispatchEvent(event);
    }
    return { commands, element, detach, pointer };
  }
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
