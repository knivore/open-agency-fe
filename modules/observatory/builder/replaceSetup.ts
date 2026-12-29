import type { FurnitureSetup } from '../engine/world/furnitureCombinations';
import type { ObservatoryLayoutDocument } from '../engine/world/layoutTypes';
import type { ObservatoryLayoutEditResult } from '../engine/world/layoutEditing';
import type { AssetIndex } from '../engine/world/setupCapture';
import {
  deleteOfficeAssembly,
  observatoryObjectGroup,
  placeOfficeAssembly,
} from '../engine/world/officeAssemblies';
import { placementGuide } from '../engine/world/placementGuide';
import { inspectObservatoryMap } from '../engine/world/layoutInspection';

// Stage the swap on a copy. The history reducer only receives the complete, checked edit.
export function replaceSetup(
  layout: ObservatoryLayoutDocument,
  mapId: string,
  id: string,
  setup: FurnitureSetup,
  assets: AssetIndex
): ObservatoryLayoutEditResult {
  const reject = (message: string) => ({
    layout,
    changed: false,
    message,
    issues: [],
  });
  const map = layout.world.maps.find((m) => m.id === mapId);
  if (!map) return reject('Select a floor first.');
  const parts = observatoryObjectGroup(map, id);
  const roomId = parts[0]?.roomId;
  if (!roomId || parts.some((o) => o.roomId !== roomId))
    return reject('Select a setup inside one room.');
  if (
    parts.some(
      (o) =>
        o.runtime?.assignedWorkflows?.length ||
        o.runtime?.workflowId ||
        o.runtime?.runId ||
        map.agents.some((a) => a.runtime?.targetObjectId === o.id)
    )
  )
    return reject('This setup is assigned. Choose an unused setup.');
  const removed = deleteOfficeAssembly(layout, mapId, id);
  if (!removed.changed) return reject(removed.message);
  const empty = removed.layout.world.maps.find((m) => m.id === mapId)!;
  const tile = layout.world.grid.tileSize;
  const preview = placementGuide(
    empty,
    assets,
    tile
  )(
    { kind: 'setup', setup, label: setup.label },
    {
      x: Math.min(...parts.map((o) => o.position.x)),
      y: Math.min(...parts.map((o) => o.position.y)),
    }
  );
  if (!preview?.valid || preview.objects.some((o) => o.roomId !== roomId))
    return reject(preview?.issue ?? 'This setup needs more space.');
  const placed = placeOfficeAssembly(
    removed.layout,
    mapId,
    preview.objects,
    roomId
  );
  if (!placed.changed) return reject(placed.message);
  const updated = placed.layout.world.maps.find((m) => m.id === mapId)!;
  const errors = (floor: typeof updated) =>
    inspectObservatoryMap(floor, assets, tile).issues.filter(
      (issue) => issue.severity === 'error'
    );
  const prior = new Set(errors(map).map((issue) => issue.message));
  const issue = errors(updated).find((issue) => !prior.has(issue.message));
  if (issue) return reject(issue.message);
  return { ...placed, message: 'Replaced setup with ' + setup.label + '.' };
}
