import { useLayoutEffect, useRef, useState } from 'react';
import { cameraPointers } from '../engine/rendering/liveCameraInput';

export function useGroundInput(
  interactive: boolean,
  full: boolean,
  commands: Parameters<typeof cameraPointers>[1]
) {
  const grid = useRef<SVGSVGElement>(null);
  const latest = useRef(commands);
  const [aspect, setAspect] = useState<number>();
  // The scene can update on every animation tick. Rebinding listeners mid-pinch
  // would drop the active pointer IDs and lose the original tap target.
  useLayoutEffect(() => {
    latest.current = commands;
  });
  useLayoutEffect(() => {
    const node = grid.current;
    if (!node || !interactive) return;
    const controller = new AbortController();
    cameraPointers(
      node,
      {
        gesture: (...args) => latest.current.gesture(...args),
        tap: (...args) => latest.current.tap(...args),
      },
      !full,
      controller.signal
    );
    let observer: ResizeObserver | undefined;
    if (full) {
      const resize = () => {
        if (node.clientHeight && node.clientWidth)
          setAspect(node.clientWidth / node.clientHeight);
      };
      resize();
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(resize);
        observer.observe(node);
      }
      node.focus({ preventScroll: true });
    }
    return () => {
      controller.abort();
      observer?.disconnect();
    };
  }, [interactive, full]);
  return { grid, aspect: full ? aspect : undefined };
}
