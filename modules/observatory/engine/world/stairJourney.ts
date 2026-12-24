import type { ObservatoryMap } from './layoutTypes';
import type { ObservatoryGridPoint as Point } from './grid';
import type { StairFlight } from './stairs';

export type Crossing = {
  map: ObservatoryMap;
  depart: StairFlight;
  arrive: StairFlight;
};

// The builder and the simulation both use adjacent pairs in map order. A
// missing return flight breaks the entire chain, even on an intermediate floor.
export function crossings(maps: ObservatoryMap[], from: ObservatoryMap, to: ObservatoryMap) {
  const start = maps.indexOf(from),
    end = maps.indexOf(to);
  if (start < 0 || end < 0 || start === end) return [];
  const step = Math.sign(end - start);
  const result: Crossing[] = [];
  for (let i = start; i !== end; i += step) {
    const map = maps[i],
      next = maps[i + step];
    const depart = map.stairs?.find((s) => s.destination === next.id && s.step === step);
    const arrive = next.stairs?.find((s) => s.destination === map.id && s.step === -step);
    if (!depart || !arrive) return [];
    result.push({ map, depart, arrive });
  }
  return result;
}

type Walk = (map: ObservatoryMap, start: Point, end: Point) => Point[];

// The exit and entry are separate lanes. Reversing the outbound path would
// send the traveller back through the wrong side of both flights.
export function walkToStairs(chain: Crossing[], origin: Point, walk: Walk) {
  return chain.map(({ map, depart, arrive }, i) => {
    const start = i ? chain[i - 1].arrive.exit : origin;
    return { map, depart, arrive, start, path: walk(map, start, depart.entry) };
  });
}
