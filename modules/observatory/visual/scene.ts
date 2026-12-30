import { checkSeats } from './seating';
import { inspectFloor } from './review';
import { gallery, catalogue } from './gallery';

import { stairIssues } from '../engine/world/stairs';
import { roomBands } from './matrix';
import { floors, office, stage, tileFor } from './stage';
export { officeVersion } from './stage';
const sheets = gallery(office[0]);
const inspected = new Map(
  Object.values(floors).map((map) => [map, inspectFloor(map, tileFor(map))])
);
export function inspect() {
  const reports = Object.entries(floors).map(([name, map]) => {
    const index = office.indexOf(map);
    const { occupants, ...result } = inspected.get(map)!;
    return {
      name,
      label: map.name,
      seats: occupants.length,
      ...result,
      stairs: index < 0 ? [] : stairIssues(office, index),
    };
  });
  return { reports, catalogue };
}
export const names = Object.keys(floors)
  .flatMap((key) => [key, key + '-occupied'])
  .concat(Object.keys(sheets));
export async function capture(name: string) {
  const occupied = name.endsWith('-occupied');
  const floor = sheets[name] ?? floors[name.replace(/-occupied$/, '')];
  const tileSize = tileFor(floor);
  const map = {
    ...floor,
    rooms: sheets[name] ? [] : floor.rooms,
    agents: occupied ? inspected.get(floor)!.occupants : [],
  };
  const regions = floor.rooms.flatMap((room) =>
    roomBands(room).map(({ x, y, width, height }) => ({
      name: room.name,
      x: x * tileSize,
      y: y * tileSize,
      width: width * tileSize,
      height: height * tileSize,
    }))
  );
  const { game, scene, engine } = await stage(map, tileSize);
  try {
    const png = game.canvas.toDataURL('image/png');
    const hidden = map.agents.length ? await checkSeats(game, engine, scene, map, tileSize) : [];
    return { png, regions, hidden };
  } finally {
    game.destroy(true);
  }
}
