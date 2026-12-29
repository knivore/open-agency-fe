# Asset Registry

Observatory uses a versioned asset registry for pixel engine assets.

## Current Scope

The live module registry is built from an asset pipeline:

- `engine/assets/catalog.generated.json` inventories every raster asset with dimensions,
  directory, filename, extension, and SHA-256.
- `engine/assets/registryCandidates.generated.json` stores generated registry candidates
  with guessed category, frame geometry, semantic tags, and review priority.
- `engine/assets/registry.overrides.json` records human-reviewed corrections for high-value
  assets.
- `engine/assets/generatedAssetRegistry.ts` and `engine/assets/assetCatalog.ts` are the
  TypeScript runtime views generated from the same source files.

Reviewed curated entries take precedence for sample-map floors, walls, furniture, decor,
and character action sheets. Phaser preload still filters to the current map's required
assets so the full registry does not force all files into a scene.

Supported MVP categories:

- `floor`
- `wall`
- `furniture`
- `decor`
- `human`

Reviewed RPG Maker-style autotile sheets can also declare `autotile` metadata. Current
supported kinds:

- `rpgmaker-a2-ground`: A2 ground/floor sheets. Local sheets are `16 x 12` cells at `32px`
  per cell, where each ground set is a `2 x 3` block.
- `rpgmaker-a4-wall`: A4 wall sheets. Local sheets are `16 x 15` cells at `32px` per cell,
  where each wall set is a `2 x 5` block.

Supported source kinds:

- `image`
- `spritesheet`

## Outdoor garden art

The builder and Observatory share 24 transparent PNGs in
`public/observatory-assets/garden/`. The first 12 were generated from text for
Open Agency. The second set used the first set as a visual reference. Keep
licensed additions in the private project, separate from this shared set.

`live/GardenArt.tsx` maps each prop to its source dimensions and display width.
A tile is 10 drawing units. Each sprite sits just above the bottom of its tile.
Tile coordinates keep planting, seating, lighting and fountain variants stable
when the item list changes order. A pergola is still a shelter, a coffee cart
still serves lunch and a parasol table still hosts picnics. Snow changes the
art without moving the objects. Walkers use the app’s character sheets.

`live/Pavilion.tsx` draws four office exteriors in SVG. The roof, number of
window rows and door offset adapt to the lot and floor count. The label shows
the full floor count even when there are more than three levels.

When changing a sprite, keep a transparent border and update its dimensions.
Keep the saved object kind and coordinates stable. They control collision,
visitor reservations and switch state in `world-sim`. Run
`npm test -- modules/observatory/live/GroundView.test.tsx` and check the
`edits garden tiles` Playwright scenario at desktop and phone sizes.

## Furniture Footprint And Collision

Generated furniture entries join the raster catalog with
`assets/furnitures/furniture-manifest.generated.json`.

See the [furniture roadmap](furniture-roadmap.md) for the interaction lookup, source
layouts and reusable combinations. The manifest points to both catalogs.

- PNG dimensions include transparent padding. A 96 × 144 image may contain a single
  chair with a 48 × 69 visible crop and a one-tile foot contact.
- Keep the layout's `size` in grid units. Preserve explicit `render.sourceCrop` in
  texture pixels, `sizePx` for the full drawing scale and `offsetPx` for the nudge.
  Replacing these with the palette preview loses the joins on split furniture.
- The pathfinder uses the placed footprint for explicitly cropped objects. Otherwise
  it uses the registry collision rectangle when present. Apply padding offsets once.
  Seats are passable and reserve their foot contact when occupied.

## Validation Rules

- `registryVersion` must match the supported registry version.
- `assetPackVersion` must be a non-empty string.
- Asset IDs must use lowercase letters, numbers, colon, or dash.
- `catalogPath` links generated and curated registry entries back to asset-pack files.
- Asset categories must be known.
- Source URIs must be non-empty and bounded.
- Sprite sheets must define positive `frameWidth` and `frameHeight`.
- A2/A4 autotile metadata must define positive `tileSize`, `columns`, and a valid source set.
- Generated catalog entries must keep stable SHA-256 hashes and path metadata.
- Duplicate asset IDs are skipped.

Invalid entries are reported and skipped. They must not crash the Phaser preload path.

## Review Workflow

Do not review hundreds of images one by one upfront. The normal flow is:

1. Add or replace files under `modules/observatory/assets`.
2. Run `node modules/observatory/scripts/generate-asset-catalog.mjs` with the needed output
   mode to refresh generated JSON/TS artifacts.
3. Open the builder Asset Pack debug drawer and inspect the high-priority review queue.
4. Promote only assets needed by current layouts or runtime behavior into
   `registry.overrides.json`.
5. Add or update the corresponding curated runtime entry in `moduleAssetRegistry.ts` only when
   that asset needs a stable semantic ID, collision, action manifest, or hand-corrected frame
   geometry.

## Open-Source Asset Boundary

`open-agency-fe` must catalog only the redistributable files tracked under
`modules/observatory/assets`. Do not copy paid or private asset packs from another repository,
and do not commit generated metadata that references files absent from this repository.

Regenerate the catalog, candidates, TypeScript registry, and furniture manifests whenever the
open asset inventory changes. CI tests must verify that every generated catalog path resolves to
a tracked Open Agency FE asset.

## Fallback

The engine creates a generated checkerboard fallback texture under
`observatory:fallback-texture`. Later rendering phases should use this key when a layout
references an asset that is missing or failed to load.
