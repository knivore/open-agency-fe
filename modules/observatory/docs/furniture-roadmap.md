# Furniture library and agent interactions

## Goal and current state

Use the same furniture definitions in the builder, live office and a future game. Phases 1–10 are implemented and checked locally in Open Agency FE. This document is the handoff for the next session. Game packs are local downloads. No external repository is required.

| Phase | Status | Evidence |
| --- | --- | --- |
| 1. Inventory and actions | Complete | 339 raster assets, 176 with default actions before placement overrides, 22 action definitions. Palette queries can match action labels. |
| 2. Agent behavior | Complete | Both office floors exercised over 100 break cycles each. Tests cover reachable seats, shared props, work recall, concurrent trips, stairs, handoffs, reviews and reduced motion. |
| 3. Reusable combinations | Complete | 44 named setups from both published floors, 201 parts and 37 explicit seat directions. Source comparisons verify links, crops, offsets, depth and action IDs. |
| 4. Builder | Complete | Five configurable presets remain. All 44 captured setups passed placement, movement, duplication, group separation, removal and seat route checks. |
| 5. Validation and reuse | Complete | 397 tests in 49 files in the suites below. TypeScript, lint, tracked art and generation checks passed. Browser checks are described below. |
| 6. Named setups | Complete | Select independent groups in one room, preserve all parent links and save a named copy in this browser. |
| 7. Visual library | Complete | Filter by collection, search by activity or name and inspect each interaction target before placing. |
| 8. Shared activities | Complete | Separate sofa cushions and table seats, synchronized replies, visual effects and immediate work priority. |
| 9. Room furnishing | Complete | Preview up to three additions and apply the whole proposal to a draft as one undoable edit. |
| 10. Game packs | Complete | Export one setup or the filtered collection. A full built-in export contains 44 setups and 65 asset records. |

Use only this repository’s tracked open inventory. Keep the public pack self-contained and office-only. Never merge a registry or generated combination list from another pack.

## Use a setup

1. Open `/observatory/builder`, select the floor and open **Manual Layout Editor → Office presets**.
2. Pick **Full kitchenette** for coffee, cold drinks and water. The selector shows its purpose, actions, grid size and four parts. Choose **Place setup on canvas**, hover and click on a clear area. Escape cancels.
3. Select a piece and leave **Move/copy/remove setup** checked to edit the group. Clear it to edit one part. Check walkable tiles, chair contacts and approaches before saving. Undo and redo work on the draft.
4. Search **Assets Palette** for an action such as **Inspect server lights**. A tabletop drink placed on a meeting table can use the table’s chairs. An assigned workstation keeps its accessories reserved.

## Source files and decisions

Paths here are relative to `modules/observatory`.

- [Furniture manifest](../assets/furnitures/furniture-manifest.generated.json) indexes PNGs. Its `interactions` and `combinations` fields reference sibling JSON files. Regeneration keeps rules separate from file scanning.
- [Interaction definitions](../assets/furnitures/furniture-interactions.json) own stable action IDs, messages, animation names, contacts, effects and bindings. [The lookup](../engine/assets/furnitureInteractions.ts) checks placed role, exact asset ID, then semantic role. An empty array disables a fallback. Unmapped decor stays passive.
- [Combination sources](../assets/furnitures/combination-sources.json) own stable IDs, display labels, groups, purpose, level and root names. The [published layout](../layouts/publishedLayout.json) owns placement. Each root name omits the prefix `object:level-<level>-`. Use independent roots in one room. The generator follows their descendants in paint order, including desk trim and equipment.
- [Generated combinations](../assets/furnitures/furniture-combinations.generated.json) contain relative positions, footprints, source crops, pixel offsets, draw order, movement flags, action IDs and chair facing. The [factory](../engine/world/furnitureCombinations.ts) uses `combination:<id>`. On placement and copy, [assembly operations](../engine/world/officeAssemblies.ts) assign new IDs. The shared `runtime.setupId` groups independent fixtures for edits. A separate `runtime.targetObjectId` links each chair or prop to its own surface.
- [Furniture contacts](../engine/rendering/furnitureContacts.ts) resolve a cushion, adjacent tile, front approach, surface or attached prop. The [floor simulation](../live/simulation.ts) reserves feet and shared props, rejects blocked routes and puts actual work first. The [idle scheduler](../live/idleVisits.ts) and [floor travel](../live/floorTravel.ts) handle guests and companions. Visiting agents return via the stairs. Work at the home desk takes precedence.
- Ambient actions are visual. Steam, paper, water and indicator lights never operate devices, send messages or start jobs. Seated front and back poses use the available facing frames and cropping. Side seats use the sitting animation. Each sofa visitor has a separate approach. A seated visitor frees the aisle for passing agents.

## Add or change content

1. For new raster art, follow [the registry guide](asset-registry.md) and run `node modules/observatory/scripts/generate-furniture-manifest.mjs` from the repository root. Check every new file is tracked and available to the full registry.
2. To add an action, update the action dictionary and bind it to the narrowest appropriate role or asset. Prefer existing supported gestures and effects. New gestures require matching character frames. Extend the typed contract and renderer for a new contact or effect.
3. To add a built-in office setup, refine it in the builder and update the published layout and corresponding saved library layout together. A local draft alone does not change the catalog. Add a source row with a stable ID and its root names. Run the combination generator after changes to layout, sources or bindings. Keep generated JSON in sync.
4. Check the setup on the canvas, including upper and lower chairs, prop reach and an open path to each functional side. Keep the aisle and stair landings clear. Run the checks below and update this checkpoint.

## Portable game data

Read the three JSON files via the manifest. Resolve a part’s PNG through `assets[].source.path` relative to the module assets directory, or use the combination catalog’s `decor` table for SVG paths relative to `public`. Include only the art licensed for that use. No Next.js or Phaser import is required to read the JSON.

Add each part’s grid position to the requested top-left origin. At 48 pixels per tile, the kitchenette counter is at (1, 2) with a (0, −48) pixel offset, the fridge at (4, 2) with the same offset, the cooler at (0, 2) and the hutch at (1, 0). The grouping spans 5 × 3 tiles. Keep the approach row below it free.

Scale destination sizes, offsets and seat insets by the target tile size divided by the exported tile size. Keep source crops in original image pixels. Draw by depth, preserving array order on ties. A nonblocking accessory may extend above its tile. Local part IDs only have meaning inside one instance. Re-key targets for each copy. Use `seatFacing` for the captured direction and recompute after moving a chair independently. Use `actionIds` to look up potential actions, then check occupancy, reach and current work before playing one.

## Phase 5 verification checkpoint

Run from the repository root.

```sh
node modules/observatory/scripts/generate-furniture-combinations.mjs
node modules/observatory/scripts/generate-furniture-combinations.mjs --check
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/vitest/vitest.mjs run modules/observatory components/workspace components/main-agent-monitor components/runs app/api/observatory app/api/agency --maxWorkers=3 --minWorkers=1
```

The checks include [catalog and placement tests](../engine/world/furnitureCombinations.test.ts) and [agent behavior tests](../live/furnitureInteractions.test.ts). The generated inventory and SVG references resolved to tracked artwork. Lint covered changed Observatory TypeScript and both generators.

- In Chromium, three temporary builder galleries displayed all 44 setups. Reviewed chairs, tabletops, screens, pantry equipment and storage. Verified the public presenter desk, joined tabletops and pantry use the public pack.
- On the office canvas, checked invalid and valid previews, cancellation, a four-part waiting area, undo, redo, duplication, part selection and action search.
- A local Vite harness mounted the real React and Phaser components with an isolated session and a read-only backend roster. On 1520 × 960 desktop, advanced the simulation clock to observe sofa, fridge, tea, table and rack arrivals. The server approach is at (8, 16), clear of the tower. A cup can only be used from a nearby seat. The test did not issue live work or change production preferences.
- In a separate real-time run an idle agent climbed to Level 2, sat with a colleague at the pantry table and exchanged greetings. Injecting a test job into the browser only recalled the visitor to the assigned chair. The backend reported eight agents and no active runs during that check.
- The galleries used temporary fixtures. The routing tests cover both floors. The checks do not imply that every unreviewed asset has an animation or that arbitrary edits preserve connectivity.

## Save a setup

In the builder, select a piece or group on the canvas and choose **Pick piece** or **Pick setup**. Check the preview, add any other pieces you want, then choose **Save setup**. You can save a setup without publishing the floor.

Saved setups use browser storage scoped to the signed-in user. Use **Export setup** to keep a copy for another browser or device.

## Browse, furnish and export

Open **Setup library** in the manual layout editor. Filter a collection or search for a name, purpose or action. The interaction preview highlights the chosen part. Select **Place on canvas** to try it on the grid. Escape cancels placement. A saved setup copies placement and interaction data without agent assignments, workflow IDs or event logs. There is no automatic device sync or ZIP import.

**Furnish room** uses [the planner](../generation/furnishRoom.ts). Pick a room and keep **Match room purpose** or choose a collection. **Preview arrangement** cycles the available options. Faded pieces are already in the room. **Apply to draft** keeps existing furniture. Undo reverses the proposal. The search stops after 48 candidate validations and can return no proposal for a crowded room. It skips passages, checks visible spacing, wall openings, agent positions and approaches, and compares connected walkable tiles with every chair occupied.

**Export setup** and **Export results** use [the pack writer](../engine/world/setupPack.ts). Unzip locally. Read schema version 1 in `furniture.json`, follow each `source.path` into `art/` and resolve each part’s action IDs in `actions`. Keep the source texture intact for crop and animation coordinates. The ZIP includes a README, deduplicated textures and the selected setups. It excludes characters, pathfinding and the app runtime. Original asset permissions still apply.

## Phase 10 verification and next steps

- 413 tests in 50 files in the suites above. Both levels were checked by clearing and refurnishing each of the 11 office rooms in test copies. The original rooms were left untouched. Run the [library tests](../engine/world/setupLibrary.test.ts) again when changing contacts, source IDs or placement rules.
- Chromium on desktop and mobile emulation covered the library and setup preview. A desktop run picked the sofa and flower table, saved and reloaded a named group, placed it, previewed a print station and applied and undid the edit. Unzipped both the single and full downloads and verified each referenced art file.
- The local harness read eight real agents and advanced its own clock to a shared break. Two agents reached different cushions, exchanged separate replies and walked back to their original destinations. The work recall test uses a local fixture. No tasks or approvals were sent to the backend.
- The production build completed with a file tracing warning for the layout storage route. Before distributing a standalone build, review its traced files. For a future game, load a small ZIP into a separate test scene and verify draw order, contacts and pathing before adding more art.
