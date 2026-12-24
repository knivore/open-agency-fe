'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@/components/library/shadcn/button';
import type { DoorwayPlan } from '../engine/world/doorGuide';
import type { ObservatoryGridPoint } from '../engine/world/grid';

const coords = ({ x, y }: ObservatoryGridPoint) => '(' + x + ', ' + y + ')';

export function DoorwayGuide({
  plan,
  onApply,
  onSingle,
  onCancel,
}: {
  plan: DoorwayPlan;
  onApply: () => void;
  onSingle: () => void;
  onCancel: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, [plan]);
  const moved = plan.point.x !== plan.entrance.x || plan.point.y !== plan.entrance.y;
  return (
    <div
      ref={panel}
      role="group"
      aria-label="Doorway preview"
      className="grid gap-2 rounded-lg border bg-background p-3 text-xs leading-relaxed text-foreground"
    >
      <div aria-live="polite" className="grid gap-1">
        <strong className="text-sm">
          {plan.from}
          {plan.to && ' → ' + plan.to}
        </strong>
        {plan.issue && (
          <span className="text-amber-800 dark:text-amber-300">
            {coords(plan.point)} · {plan.issue}
          </span>
        )}
        {plan.proposed ? (
          <span>
            {moved
              ? plan.existing
                ? 'Move the door to '
                : 'Use the clear tile at '
              : plan.existing
                ? 'Keep the door at '
                : 'Add a door at '}
            {coords(plan.entrance)} and {plan.openOpposite ? 'open' : 'use'} the {plan.facing} wall
            at {coords(plan.landing)}.{moved && ' Furniture stays in place.'}
          </span>
        ) : (
          <span>Try another wall tile or adjust the layout first.</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {plan.proposed && (
          <Button type="button" size="sm" onClick={onApply}>
            {moved ? 'Use nearby opening' : plan.existing ? 'Open opposite wall' : 'Connect rooms'}
          </Button>
        )}
        {!plan.existing && (
          <Button type="button" size="sm" variant="outline" onClick={onSingle}>
            This side only
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
