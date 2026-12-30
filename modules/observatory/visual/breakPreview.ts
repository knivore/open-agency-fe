import type { Work } from '../live/activity';
import { floorStates } from '../live/floorTravel';
import type { staff } from './workday';

export function breakPreview({ floor, simulate, clock }: ReturnType<typeof staff>) {
  return {
    mode: 'Scheduled break',
    states: (work: Work[]) => floorStates(floor, simulate, work, clock(7000), []),
  };
}
