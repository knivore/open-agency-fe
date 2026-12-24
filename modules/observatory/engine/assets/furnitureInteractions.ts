import catalog from '../../assets/furnitures/furniture-interactions.json';

export type FurnitureAction = {
  id: string;
  label: string;
  message: string;
  group: 'leisure' | 'pantry';
  contact: 'adjacent' | 'front' | 'surface' | 'cushion' | 'prop';
  animation: 'idle' | 'pick-up' | 'phone' | 'reading';
  effect?: 'steam' | 'water' | 'chill' | 'snack' | 'lights' | 'paper';
  anchor?: { x: number; y: number };
  extraAnchors?: { x: number; y: number }[];
  shared?: string[];
  facing?: 'down' | 'up' | 'left' | 'right';
};

type Bindings = Record<string, string[]>;
export interface FurnitureCatalog {
  schemaVersion: number;
  actions: Record<string, Omit<FurnitureAction, 'id'>>;
  roles: Bindings;
  assets: Bindings;
  semanticRoles: Bindings;
}

// Keep the join independent of Next, Phaser and the registry. A game can use
// the same JSON with raw manifest rows (id, semanticRole) and its own renderer.
export function createFurnitureLookup(data: FurnitureCatalog) {
  if (data.schemaVersion !== 1) throw Error('Unsupported furniture interaction catalog');
  const actions = new Map(Object.entries(data.actions).map(([id, a]) => [id, { ...a, id }]));
  function compile(bindings: Bindings) {
    return new Map(
      Object.entries(bindings).map(([key, ids]) => [
        key,
        ids.map((id) => {
          const action = actions.get(id);
          if (!action) throw Error(`Unknown furniture action ${id} on ${key}`);
          return action;
        }),
      ])
    );
  }
  const roles = compile(data.roles),
    assets = compile(data.assets),
    defaults = compile(data.semanticRoles);
  return (
    assetId: string,
    semanticRole?: string,
    placedRole?: string | null
  ): readonly FurnitureAction[] =>
    // An explicit empty list suppresses a default, e.g. a desk's decorative top.
    roles.get(placedRole ?? '') ?? assets.get(assetId) ?? defaults.get(semanticRole ?? '') ?? [];
}

export const furnitureActions = createFurnitureLookup(catalog as FurnitureCatalog);

export function assetActions(asset: { id: string; tags?: string[] }, role?: string | null) {
  const semantic = asset.tags?.find((t) => t.startsWith('role:'))?.slice(5);
  return furnitureActions(asset.id, semantic, role);
}
