'use client';

import { useState } from 'react';
import {
  AlignStartHorizontal,
  AlignStartVertical,
  Columns3,
  Copy,
  Magnet,
  Minus,
  Plus,
  Rows3,
  Space,
  X,
} from 'lucide-react';
import type { ObservatoryCameraState } from '../engine/scenes/OfficeScene';
import type { ObservatoryGridRect as Rect } from '../engine/world/grid';
import { measure, type ArrangeAction, type CanvasPreview, type Plan } from './arrange';
import styles from './ArrangementControls.module.css';

export type Actions = {
  boxes: Rect[];
  snap: boolean;
  onSnap: () => void;
  onDuplicate: () => void;
  onArrange: (action: ArrangeAction) => void;
  onClose: () => void;
};

export function PlacementBar({
  label,
  plan,
  repeat,
  anchored,
  gap,
  snap,
  onGap,
  onSnap,
  onRepeat,
  onCancel,
}: {
  label: string;
  plan?: Plan | null;
  repeat: boolean;
  anchored: boolean;
  gap: number;
  snap: boolean;
  onGap: (n: number) => void;
  onSnap: () => void;
  onRepeat: () => void;
  onCancel: () => void;
}) {
  const status =
    plan?.issue ??
    (repeat && !anchored && (plan?.boxes.length ?? 0) < 2
      ? 'Drag a row or tap its start'
      : anchored && (!plan || plan.boxes.length === 1)
        ? 'Tap the last position'
        : (plan?.hint ?? 'Click to place or drag a row'));
  return (
    <div className={styles.bar} role="group" aria-label="Placement tools">
      <div className={styles.caption} role="status" data-error={!!plan?.issue}>
        <strong>{label}</strong>
        <span>{status}</span>
      </div>
      <div className={styles.buttons}>
        <button
          type="button"
          aria-label="Repeat placement"
          aria-pressed={repeat}
          onClick={onRepeat}
          title="Place a row by dragging or tapping twice"
        >
          <Columns3 />
          Row
        </button>
        {repeat ? (
          <div className={styles.stepper}>
            <button
              type="button"
              aria-label="Decrease gap"
              onClick={() => onGap(gap - 1)}
              disabled={!gap}
            >
              <Minus />
            </button>
            <span>Gap {gap}</span>
            <button
              type="button"
              aria-label="Increase gap"
              onClick={() => onGap(gap + 1)}
              disabled={gap >= 8}
            >
              <Plus />
            </button>
          </div>
        ) : (
          <Snap snap={snap} onSnap={onSnap} />
        )}
        <button type="button" aria-label="Cancel · Esc" title="Cancel · Esc" onClick={onCancel}>
          <X />
        </button>
      </div>
    </div>
  );
}

function Snap({ snap, onSnap }: Pick<Actions, 'snap' | 'onSnap'>) {
  return (
    <button
      type="button"
      aria-pressed={snap}
      onClick={onSnap}
      aria-label="Snap to edges"
      title="Snap to walls and furniture within one tile"
    >
      <Magnet />
    </button>
  );
}

const commands = [
  ['alignY', 'Align top edges', AlignStartVertical],
  ['alignX', 'Align left edges', AlignStartHorizontal],
  ['spaceX', 'Space horizontally', Columns3],
  ['spaceY', 'Space vertically', Rows3],
] as const;

function Tools({ actions, anchor }: { actions: Actions; anchor: React.CSSProperties }) {
  const [expand, setExpand] = useState(false);
  const count = actions.boxes.length;
  return (
    <div className={styles.float} style={anchor} role="group" aria-label="Selection actions">
      {count > 1 && expand ? (
        <>
          <button
            type="button"
            onClick={() => setExpand(false)}
            aria-label="Close arrangement tools"
            title="Back"
          >
            <X />
          </button>
          {commands.map(([action, label, Icon]) =>
            count < 3 && action.startsWith('space') ? null : (
              <button
                type="button"
                key={action}
                aria-label={label}
                title={label}
                onClick={() => actions.onArrange(action)}
              >
                <Icon />
              </button>
            )
          )}
        </>
      ) : (
        <>
          <Snap {...actions} />
          <button
            type="button"
            aria-label="Duplicate on canvas"
            title="Duplicate on canvas"
            onClick={actions.onDuplicate}
          >
            <Copy />
          </button>
          {count > 1 && (
            <button
              type="button"
              aria-expanded={expand}
              title="Align and distribute"
              onClick={() => setExpand(true)}
            >
              <Space />
              Arrange
            </button>
          )}
          <button
            type="button"
            aria-label="Clear selection"
            title="Clear selection · Esc"
            onClick={actions.onClose}
          >
            <X />
          </button>
        </>
      )}
    </div>
  );
}

export function ArrangementOverlay({
  view,
  tile,
  plan,
  actions,
}: {
  view: ObservatoryCameraState;
  tile: number;
  plan?: CanvasPreview | null;
  actions?: Actions;
}) {
  const left = (n: number) => (n * tile - (view.viewX ?? view.scrollX)) * view.zoom;
  const top = (n: number) => (n * tile - (view.viewY ?? view.scrollY)) * view.zoom;
  const unit = tile * view.zoom;
  const boxes = plan?.boxes ?? actions?.boxes ?? [];
  const gaps = plan?.gaps ?? measure(boxes);
  const main = boxes[0];
  const size = actions && actions.boxes.length > 1 ? 234 : 144;
  // Keep controls beside the primary selection even on a zoomed or narrow floor.
  const anchor = main
    ? {
        left:
          'clamp(' +
          size / 2 +
          'px, ' +
          left(main.x + main.width / 2) +
          'px, 100% - ' +
          size / 2 +
          'px)',
        top:
          'clamp(4px, ' +
          (top(main.y) > 64 ? top(main.y) - 56 : top(main.y + main.height) + 8) +
          'px, 100% - 52px)',
      }
    : {};
  return (
    <>
      <div className={styles.overlay} aria-hidden="true">
        <svg
          width="100%"
          height="100%"
          data-clearance={plan?.valid ? 'clear' : plan ? 'blocked' : undefined}
        >
          {plan?.path?.map((p, i) => (
            <circle
              key={i}
              cx={left(p.x + 0.5)}
              cy={top(p.y + 0.5)}
              r={Math.max(2, Math.min(5, unit * 0.13))}
              fill="#08796c"
              stroke="white"
              strokeWidth="1.5"
            />
          ))}
          {boxes.map((b, i) => (
            <rect
              key={i}
              x={left(b.x) + 1}
              y={top(b.y) + 1}
              width={Math.max(1, b.width * unit - 2)}
              height={Math.max(1, b.height * unit - 2)}
              rx="3"
              stroke={plan && !plan.valid ? '#bf2535' : '#00675e'}
              strokeWidth="2"
              strokeDasharray={i ? '4 3' : undefined}
              fill="none"
            />
          ))}
          {gaps.map(({ axis, gap, at }, i) => {
            const dx = axis === 'x' ? (unit * gap) / 2 : 0,
              dy = axis === 'y' ? (unit * gap) / 2 : 0;
            return (
              <g key={i} transform={'translate(' + left(at.x) + ' ' + top(at.y) + ')'}>
                <path
                  d={'M' + -dx + ' ' + -dy + ' L' + dx + ' ' + dy}
                  stroke="#02463f"
                  strokeWidth="2"
                />
                <rect
                  x="-10"
                  y="-9"
                  width="20"
                  height="18"
                  fill="#063f3c"
                  stroke="#ecfdf5"
                  rx="5"
                />
                <text textAnchor="middle" y="4" fontSize="12" fontWeight="650" fill="white">
                  {gap}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      {actions && main && !plan && <Tools actions={actions} anchor={anchor} />}
      {plan?.move && (
        <span className={styles.hint} data-error={!plan.valid} role="status">
          {plan.hint}
        </span>
      )}
    </>
  );
}
