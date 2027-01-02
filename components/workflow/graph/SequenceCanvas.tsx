import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { motion, useIsPresent } from 'framer-motion';
import { ArrowLeft, ArrowLeftRight } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import { useGraphMotion } from '@/lib/useGraphMotion';
import styles from './workflowGraph.module.css';

type Props = {
  recorded: boolean;
  revealOnOpen?: boolean;
  children: ReactNode;
  onBack: () => void;
  onZoomOut?: () => void;
};

// Match the canvas camera's 320 ms focus transition.
const transition = { duration: 0.32, ease: 'easeOut' } as const;

function moveCards(stage: HTMLElement) {
  const frame = stage.parentElement?.querySelector('[data-graph-viewport]');
  if (!frame || !stage.animate) return;
  const cards = new Map(
    Array.from(frame.querySelectorAll<HTMLElement>('.react-flow__node[data-id]'), (node) => [
      node.dataset.id,
      node.querySelector<HTMLElement>('.workflow-graph-node-card'),
    ])
  );
  const area = stage.getBoundingClientRect();
  const animations: Animation[] = [];
  for (const heading of stage.querySelectorAll<HTMLElement>('[data-sequence-node]')) {
    const card = cards.get(heading.dataset.sequenceNode);
    if (!card || !card.offsetWidth) continue;
    const from = card.getBoundingClientRect(),
      to = heading.getBoundingClientRect();
    if (
      !from.width ||
      !from.height ||
      from.right < area.left ||
      from.left > area.right ||
      from.bottom < area.top ||
      from.top > area.bottom ||
      to.right < area.left ||
      to.left > area.right
    )
      continue;
    // The source card inherits the React Flow camera's scale. Convert screen
    // deltas back to graph units without ever editing saved node positions.
    const zoom = from.width / card.offsetWidth;
    const x = (to.left - from.left) / zoom,
      y = (to.top - from.top) / zoom;
    animations.push(
      card.animate(
        [
          { transformOrigin: 'top left', transform: 'none' },
          {
            transformOrigin: 'top left',
            transform: `translate(${x}px,${y}px) scale(${to.width / from.width},${to.height / from.height})`,
          },
        ],
        {
          duration: transition.duration * 1000,
          easing: 'cubic-bezier(.2,.7,.2,1)',
          fill: 'forwards',
        }
      )
    );
  }
  return () => animations.forEach((a) => a.cancel());
}

export function SequenceCanvas({ recorded, revealOnOpen, children, onBack, onZoomOut }: Props) {
  const stage = useRef<HTMLElement>(null);
  const present = useIsPresent();
  const animate = useGraphMotion();
  // On short screens the replay controls can fill the viewport. Reveal an explicitly
  // opened sequence once, without moving the page on graph zoom or each replay tick.
  useLayoutEffect(() => {
    const el = stage.current;
    if (revealOnOpen && el && el.getBoundingClientRect().top > window.innerHeight / 2) {
      el.scrollIntoView({ block: 'start', inline: 'nearest' });
    }
  }, [revealOnOpen]);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    el.inert = !present;
    if (!present) {
      el.parentElement?.focus({ preventScroll: true });
      return;
    }
    el.focus({ preventScroll: true });
    return animate ? moveCards(el) : undefined;
  }, [animate, present]);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el || !onZoomOut || !present) return;
    const back = onZoomOut;
    // Keep long recordings scrollable. A deliberate zoom-out gesture on the
    // canvas or a pinch anywhere returns to the same camera.
    let delta = 0,
      last = 0;
    function wheel(e: WheelEvent) {
      const scroll = (e.target as Element).closest('[data-sequence-scroll]');
      if (!e.ctrlKey && scroll && scroll.scrollHeight > scroll.clientHeight) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (e.timeStamp - last > 240 || e.deltaY < 0) delta = 0;
      last = e.timeStamp;
      delta += Math.max(0, e.deltaY) * (e.deltaMode === 0 ? 1 : 32);
      if (delta >= (e.ctrlKey ? 16 : 90)) back();
    }
    let span = 0;
    function pinch(e: TouchEvent) {
      if (e.touches.length !== 2) {
        span = 0;
        return;
      }
      const [a, b] = Array.from(e.touches);
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (!span) span = distance;
      if (distance < span * 0.78) back();
    }
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', pinch);
    el.addEventListener('touchmove', pinch);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('touchstart', pinch);
      el.removeEventListener('touchmove', pinch);
    };
  }, [onZoomOut, present]);
  return (
    <motion.section
      ref={stage}
      aria-label="Sequence details"
      data-assistant-private=""
      aria-hidden={!present}
      tabIndex={-1}
      className={`${styles.sequenceCanvas} scroll-mt-36 lg:scroll-mt-20`}
      initial={animate ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: animate ? transition.duration / 2 : 0 } }}
      transition={animate ? { ...transition, delay: transition.duration / 3 } : { duration: 0 }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onBack();
      }}
    >
      <div className={styles.sequenceBar}>
        <Button type="button" size="sm" variant="outline" onClick={onBack}>
          <ArrowLeft size={15} /> Back to graph
        </Button>
        <strong>
          <ArrowLeftRight size={15} />
          {recorded ? 'Recorded sequence' : 'Configured sequence'}
        </strong>
        <span>
          {recorded ? 'Select an event to seek the replay' : 'Expected inputs and outputs'}
        </span>
      </div>
      <div className={styles.sequenceBody} data-sequence-scroll="">
        {children}
      </div>
    </motion.section>
  );
}
