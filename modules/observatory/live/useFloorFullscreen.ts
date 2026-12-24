import { useEffect, useRef, useState } from 'react';

// Keep Phaser in the same DOM node. Moving the canvas to a dialog portal would
// restart the scene and lose in-flight movement and the active camera gesture.
export function useFloorFullscreen() {
  const panel = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const node = panel.current!;
    const sync = () => setActive(document.fullscreenElement === node);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  async function toggle() {
    const node = panel.current;
    if (!node) return;
    setError(false);
    try {
      if (document.fullscreenElement === node) await document.exitFullscreen();
      else await node.requestFullscreen();
    } catch {
      setError(true);
    }
  }

  return { panel, active, toggle, error };
}
