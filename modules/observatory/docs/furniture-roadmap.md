# Furniture library and agent interactions

## Goal and current state

Use the same furniture definitions in the builder, live office and a future game. Phases 1–10 and shared phases 15–36 are implemented and checked locally in Open Agency FE. This document is the handoff for the next session. Game packs are local downloads. No external repository is required.

| Phase | Status | Evidence |
| --- | --- | --- |
| 1. Inventory and actions | Complete | 339 raster assets, 176 with default actions before placement overrides, 22 action definitions. Palette queries can match action labels. |
| 2. Agent behavior | Complete | Both office floors exercised over 100 break cycles each. Tests cover reachable seats, shared props, work recall, concurrent trips, stairs, handoffs, reviews and reduced motion. |
| 3. Reusable combinations | Complete | 45 named setups, 204 parts and 38 explicit seat directions. Source comparisons verify links, crops, offsets, depth and action IDs. |
| 4. Builder | Complete | Five configurable presets remain. Setup tests cover placement, movement, duplication, group separation, removal and seat routes. |
| 5. Validation and reuse | Complete | 397 tests in 49 files in the suites below. TypeScript, lint, tracked art and generation checks passed. Browser checks are described below. |
| 6. Named setups | Complete | Select independent groups in one room, preserve all parent links and save a named copy in this browser. |
| 7. Visual library | Complete | Filter by collection, search by activity or name and inspect each interaction target before placing. |
| 8. Shared activities | Complete | Separate sofa cushions and table seats, synchronized replies, visual effects and immediate work priority. |
| 9. Room furnishing | Complete | Preview up to three additions and apply the whole proposal to a draft as one undoable edit. |
| 10. Game packs | Complete | Export one setup or the filtered collection. A full built-in export contains 45 setups and 66 asset records. |
| 15. Guided doorway corrections | Complete | Seven office templates, 49 ordered pairs and two-way agent routes. |
| 16. Intelligent room furnishing | Complete | Rank missing facilities and preview routes from entrances to new furniture. |
| 17. Whole-room redesign | Complete | Compare grouped moves, missing facilities and matching decor while preserving agent access. |
| 18. Whole-floor redesign | Complete | Compare all rooms, reserve passageways and check stairs in both directions between levels. |
| 19. Whole-building redesign | Complete | Distribute spare rooms, plan every level in one draft edit and trace visits across multiple flights. |
| 20. Whole-building generation | Complete | Generate a furnished building and check agent journeys through connected levels. |
| 21. Departments and permanent workstations | Complete | Match staff to rooms, keep desks across visits and repair displaced assignments. |
| 22. Building generation by department | Complete | Size team rooms from the live roster and check reachable workstations before applying. |
| 23. Adaptive building expansion | Complete | Add workstations, extend team rooms and connect new levels while keeping existing furniture and valid home desks. |
| 24. Building optimization and consolidation | Complete | Review usable capacity, reuse vacant offices, protect assignments and restore furnished reserve levels. |
| 25. Activity and movement | Complete | Observe local room usage and walking patterns without retaining agent histories. |
| 26. Project collaboration | Complete | Connect project rooms with actual workflows while keeping home desks stable. |
| 27. Furniture and composition | Complete | Select complete, coordinated setups and complementary decorations with path checks. |
| 28. Living environments | Complete | Add time of day, lighting and weather with accessible controls. |
| 29. Campus | Complete | Connect separate buildings and outdoor spaces with navigable paths. |
| 30. Interactive grounds | Complete | Edit paths, entrances and outdoor furniture. Follow agents on walks. |
| 31. Campus generation | Complete | Choose connected building positions and shared amenities. |
| 32. Shared facilities | Complete | Use cafeterias, gyms and recreation spaces together. |
| 33. Daily routines | Complete | Schedule optional breaks around work, preferences and weather. |
| 34. Interactive objects | Complete | Animate objects and remember their local state. |
| 35. Workplace optimization | Complete | Turn local observations into reviewable draft changes. |
| 36. Simulation engine | Complete | Package portable simulation rules and a standalone example. |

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
- [Combination sources](../assets/furnitures/combination-sources.json) own stable IDs, display labels, groups, purpose, level and root names. The [published layout](../layouts/publishedLayout.json) owns placement for setups in the office. Presets removed from the floor keep their original linked pieces in the source entry’s `objects` list so the builder can still place them. Each root name omits the prefix `object:level-<level>-`. Use independent roots in one room. The generator follows their descendants in paint order, including desk trim and equipment.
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

## Phase 15 office room combinations and guided doorways

- Select a room in **/observatory/builder**, choose **Door tool**, then click a straight shared wall. The [guide](../engine/world/doorGuide.ts) previews both tiles in teal. A dashed red tile marks a blocked choice. If the same wall offers a clear approach, **Use nearby opening** shows where the door will move. The guide stops at corners and other rooms. It never moves a chair or another fixture.
- **Connect rooms** adds one door and opens the opposite face. **This side only** keeps the original manual behavior. Click the warning in **Layout checks** to review a one-sided door, even if another panel is usable. **Open opposite wall** keeps the original panel. **Cancel** leaves the draft unchanged. One **Undo** reverses the entire correction. Selecting an existing panel directly still removes it.
- [Doorway tests](../engine/world/doorGuide.test.ts) cover all four wall directions, outer edges, corners, blocked approaches, stale previews, two-panel repairs and 49 ordered pairs of office templates. Each pair uses the agent pathfinder in both directions with seat reservations enabled. These checks cover the doorway and nearby approaches. The layout inspector checks the rest of the floor.

- The [browser tests](../../../e2e/observatory.spec.ts) connect Reception to Common Work Area and exercise cancellation, manual single-side editing, correction and undo. Try the east wall at (6, 7). Furniture blocks the approach, so the guide proposes (6, 5) and (7, 5). The correction clears both the closed wall and the isolated tile. Only the browser draft changes.
- Local verification passed 448 tests and six Chromium checks. Repeated the doorway click scenarios three times with scrolling. The canvas refreshes its pointer coordinates when the workspace moves. Tests use a local account and isolated browser drafts. The production build retains the layout storage tracing warning.

## Phase 16 intelligent room furnishing

Open **Setup library → Furnish room**. Leave **Match room purpose** selected for automatic suggestions, or choose a collection. **Preview arrangement** keeps existing items in place and looks for up to three useful additions. Orange markers indicate clear entrances. Green lines show sample agent routes to new seats and standing points. The faint furniture is already in the draft. Preview again to try alternatives where space allows. **Apply to draft** is a single edit, reversible with **Undo**.

- [Room needs](../generation/furnishingNeeds.ts) use the room name and kind, agent count, dimensions, furniture roles and supported actions. The planner reassesses what is missing after each setup. A shared office can repeat desks. A lab that already has a printer does not need another print station.
- [Placement](../generation/furnishRoom.ts) checks full sprites as well as collision footprints. It scores open space, nearby furniture and existing paths. The search tries up to eight positions per candidate and 48 checks per preview. If nothing fits, the draft stays unchanged. A different style or more space may help.
- [Access checks](../generation/furnishingRoutes.ts) reserve door lanes on both sides, keep existing connected areas intact with chairs occupied, and check that agents can reach seats and standing contacts within the room. A single-room template without doors uses an interior starting point. The preview illustrates static routes, so moving agents may take different paths.
- [Regression tests](../generation/furnishRoom.test.ts) cover both office levels, hand-placed items, desk counts, table sizes and sealed entrances. A local sweep of 110 empty, partially furnished and complete office cases verified 571 routes with the agent pathfinder. [Chromium tests](../../../e2e/observatory.spec.ts) exercise desktop and mobile previews, applying a partial pantry and undoing it in an isolated browser draft.

## Phase 17 whole-room redesign

In **Setup library → Furnish room**, change **Plan** from **Add furniture** to **Redesign room**. Pick a room, style and density, then choose **Preview arrangement**. Compare **Current room** with **Proposed layout**. The preview lists the groups that moved, new setups and decorations. Faded items stay in place, orange markers identify entrances and green lines trace example walks to changed furniture. **Apply to draft** records one edit for **Undo** and **Redo**. Previewing or closing the dialog leaves the draft intact.

| Density | Maximum new setups | Maximum decorations | Floor space reserved when adding obstacles |
| --- | ---: | ---: | ---: |
| Open | 1 | 1 | 68% |
| Balanced | 2 | 2 | 53% |
| Detailed | 3 | 3 | 42% |

- [Rearrangement](../generation/rearrangeRoom.ts) keeps existing IDs, offsets, seat links and grouped props. It protects assigned desks, agent homes, fixed appliances, wall fixtures and seating anchored to rugs. It leaves ambiguous assemblies in place and never deletes items to meet a density target.
- [Spacing](../generation/furnishingSpace.ts) rewards covering large empty areas while keeping approaches clear. It considers the visible artwork, collision tiles, chair clearance and routes. The search checks at most 32 moves, accepts improvements over the current position, then looks for missing services and [decorations](../generation/roomDecorations.ts). A crowded room may get only a wall accent or no change.
- [Validation](../generation/furnishRoom.ts) compares each step with both the original room and the last accepted layout. It rejects new inspection issues, obstructed entrances, split walking areas, lost interactions and excessive detours. The path check treats other chairs as occupied. Routes are estimates for the draft and do not predict live traffic.
- [Planner tests](../generation/furnishRoom.test.ts) cover crowded workstations, assigned seats, fixed appliances, grouped props, rugs, movement without additions and closed rooms. A local sweep exercised 11 rooms on both office levels in three states and three densities, with 300 proposed routes checked across 99 cases. [Chromium tests](../../../e2e/observatory.spec.ts) cover desktop and mobile comparisons, changes of density, draft isolation, Undo and Redo.

## Phase 18 whole-floor redesign

Select the level in the builder and open **Setup library → Redesign floor**. Choose **Open**, **Balanced** or **Detailed**, then **Preview arrangement**. Compare the two floor plans, follow the green walking routes and check the destinations marked on the stairs. Expand a room in the change list to highlight it in both plans. **Apply to draft** updates the selected floor in one edit. **Undo** and **Redo** cover the entire edit.

- The [floor planner](../generation/redesignFloor.ts) works through the rooms by purpose. Each room sees the changes accepted so far. It favours different compatible setups across the floor while keeping existing room boundaries, doorways and corridor furniture intact.
- [Route checks](../generation/floorRoutes.ts) use the live grid pathfinder. The planner protects routes through connecting rooms, reserves occupied seats and stair tiles, and checks the proposed furniture approaches again after rebuilding the floor. A disconnected layout needs correction before Apply. These checks cannot predict traffic or restore every previously inaccessible interaction.
- [Stairs](../engine/world/stairs.ts) follow the level order in the layout. A single floor has none. Each pair of adjacent floors needs a flight in each direction, so middle floors have both up and down stairs. The builder and live view derive these links from the layout, keeping generated stairs and short fallback halls out of saved furniture. If no safe landing fits, the builder identifies the affected levels and blocks deployment.
- [Planner tests](../generation/redesignFloor.test.ts) and [browser tests](../../../e2e/observatory.spec.ts) cover navigation, comparison and draft history. A local sweep checked 18 floor configurations and 858 routes with simulated agents across both office levels, three densities and empty, partially furnished and populated rooms.

## Phase 19 whole-building redesign

Open **Setup library → Redesign building**, choose the density and select **Preview building**. Switch levels to compare each floor and expand a room to inspect its changes. Open **Trace a room-to-room walk** and select the two rooms. The green line follows the selected level of the trip. The total counts horizontal grid steps between room entrances and reports stair flights separately. **Apply building to draft** records one reversible change. Previewing, changing levels and closing the library leave the draft intact.

- The [building planner](../generation/redesignBuilding.ts) checks the original and rebuilt navigation maps. It shares setup choices across floors, prioritises missing services and preserves through routes. Blocked entrances, isolated stations or a missing return flight prevent a partial edit. The saved layout keeps the original floor order, room footprints, doorways, corridor furniture and agent assignments.
- [Room distribution](../generation/buildingRooms.ts) considers room size, walking distance to the landing, agent counts and the location of similar rooms. Only unoccupied, empty rooms with generic names such as “Manual Room 4” and no runtime metadata can be reassigned. A new room name appears in the report only when a setup fits.
- [Stair journeys](../engine/world/stairJourney.ts) link neighbouring flights in level order. [Live travel](../live/floorTravel.ts) checks outward and return paths with residents in place, then advances the sprite and following camera one level at a time. A new assignment can turn a traveller back on a transfer floor. Landing reservations keep simultaneous journeys separate. [Roster placement](../live/placement.ts) protects routes to stairs when extra agents need standing positions.
- [Planner tests](../generation/redesignBuilding.test.ts), [trip tests](../live/floorTravel.test.ts) and [browser tests](../../../e2e/observatory.spec.ts) cover draft isolation, Undo and Redo, blocked stairs and following an agent from level 1 through level 2 to level 3 and back. A local sweep using 14 simulated residents checked 36 building configurations, 7,866 directed room pairs, 960 home/stair paths and 54 round trips. Walk previews estimate paths with reserved seats. Live traffic can change the route and time taken.

## Phase 20 whole-building generation

Open **Setup library → Generate building**. Choose the team workstation count and leave **Levels** on Automatic for up to six desks per level. A manual choice supports one to five levels with up to twelve team desks per level and thirty in total. The existing draft roster sets the minimum. Reception desks and other activity stations are additional.

- **Preview building** creates a fresh floor plan. Each level has four or six rooms, with extra space for opposing desk rows. **Varied floors** rotates between a gallery, parallel wings and offset halls. The planner sizes the rooms around their purposes, cuts L and T shapes and opens paired doors into connected passages. The generator uses the Open Agency office collection.
- Switch floors or expand a room to inspect its footprint and furniture. **Trace a room-to-room walk** shows the route between entrances. **Generate another** varies the arrangement. **Replace draft building** replaces the floors, walls, room assignments and contents together, retaining draft agents and assigning them new desks. Undo restores the previous building in the current editing session. Publishing remains a separate action.
- [Floor planning](../generation/buildingPlan.ts) and [generation](../generation/generateBuilding.ts) build new maps from the workstation brief. The planner reserves chair approaches before adding facilities and decorations. It uses the same route checks and stair derivation as building redesign. The saved draft contains corridor geometry, and the viewer derives the flights from the order and clearances on those floors.
- [Generator tests](../generation/generateBuilding.test.ts) cover empty worlds, capacity, shared floors, live seating and return paths. [Builder tests](../../../e2e/observatory.spec.ts) exercise preview isolation, regeneration, mobile layout, replacement, history and reload. A local simulation checked 64 buildings across 140 floors, 704 rooms and 1,344 occupied desk and stair routes.
- Live check with isolated layout storage and eight backend agents. Generated 15 workstations on three levels. A visitor crossed level 2, sat at the pantry table for tea on level 3 and returned to the assigned desk. An idle agent independently visited a meeting room on level 2 and returned. The inspector confirmed occupancy at each stop. The mini-map tracks feet while walking so the room history excludes rooms above a corridor.

## Phase 21 departments and permanent workstations

- [Department rules](../live/departments.ts) match declared department or team, role, responsibilities, runtime role, agent kind, purpose, objective, description and name, in that order. Evaluation and test harness roles belong to Quality Assurance. Embedding workers join Engineering, voice companions join Support and source verification joins Research. Unrecognised roles default to General and the main profile defaults to Leadership. Temporary reviewers and workflow visitors can appear without acquiring a desk.
- [Station discovery](../live/stations.ts) checks linked staff chairs, room boundaries, transitions, occupied seats and reachable aisles. [The planner](../live/organization.ts) preserves valid homes, fits groups near their peers and favours rooms that match their duties. It uses floor, room and object IDs, so moving a desk within its room does not break a pin. Replacing a desk or moving it out of the room releases the pin.
- The dashboard and Observatory share [one seating API](../../../app/api/observatory/seating/route.ts). It validates edits against the current floor plan and rejects stale revisions or occupied desks. Only identifiers and department choices are needed to assign desks. No prompts, conversations or task contents belong in the seating record.
- Plans belong to the signed-in user and building. Use a persistent `AGENCY_OBSERVATORY_DATA_DIR` to retain plans through deployments. The fallback directory is `.next/observatory-data`. Updates are serialized within one server process.
- [Seating tests](../live/organization.test.ts) cover grouping, role changes, moves, vacancies, overflow and route checks. [API tests](../../../app/api/observatory/seating/route.test.ts) cover account separation and conflicting edits. [Browser tests](../../../e2e/observatory.spec.ts) keep synthetic rosters in memory and check that a pinned station survives a reload.

## Phase 22 building generation by department

- [Live departments](../components/useBuildingTeams.ts) uses the same roster classifier as the dashboard. A read-only request retrieves the current user's saved overrides for the published world. Layouts store department labels without copying live agent identities or work data.
- [The planner](../generation/departmentPlan.ts) balances larger teams across rooms of up to six desks. It favours nearby rooms for related roles, ground-floor space for public-facing teams and upper floors for leadership. Each level fits up to four team rooms and twelve planned desks, plus shared facilities. Five levels are available. Preview rejects unmet capacity.
- [Generation](../generation/generateBuilding.ts) chooses equipment suited to the team and checks linked chairs against live station discovery. Automatic seating reserves tagged rooms for their teams. A user can still explicitly pin an agent to an available desk. The building only changes when the user applies a preview.
- [Planner tests](../generation/departmentPlan.test.ts), [generation tests](../generation/generateBuilding.test.ts) and [browser checks](../../../e2e/observatory.spec.ts) cover roster changes, overrides, overflow, split teams, walking routes and draft isolation.

## Phase 23 adaptive building expansion

- [Expansion](../generation/expandBuilding.ts) compares reachable linked desks with live department demand, including pins and optional spares. Existing team rooms get first priority. A clear exterior edge can expand without moving doors, fixtures or neighbouring rooms. Only empty rooms with generic names can change purpose.
- Any remaining demand uses the smallest feasible number of new levels within the five-level limit. Before accepting a preview, the builder checks existing seat positions, capacity, room entrances and two-way stair travel.
- The planner reads the current account’s seating revision without writing it. A roster or revision change clears stale previews. Expanded layouts keep valid shared homes through the `preserveHomes` flag. Fresh generation clears this setting. Identity and seating records stay separate from the layout.
- [Expansion tests](../generation/expandBuilding.test.ts) and [browser checks](../../../e2e/observatory.spec.ts) cover existing offices, department growth, conflicting floor IDs, insufficient space, draft isolation and Undo.

## Phase 24 building optimization and consolidation

- [Optimization](../generation/optimizeBuilding.ts) measures occupancy from the signed-in roster and reachable workstations. The planner protects assigned homes, workflow bindings, authored characters and rooms locked during review. Reuse an empty department office only when the previous team can spare every desk. Generic empty rooms can gain a missing pantry, meeting space or lounge.
- Surplus top floors go into `world.reserveFloors` in order, with their IDs and all furnishings. Active routes exclude them. Restoration and expansion reconnect stairs and check retained seat contacts. Generating a replacement building discards the previous reserve along with the active floors.
- [Builder](../components/BuildingOptimization.tsx) previews the effects of a change before a single undoable draft edit. [Tests](../generation/optimizeBuilding.test.ts) check repeated IDs across floors, pins, spares, services, locks and round trips. [Browser coverage](../../../e2e/observatory.spec.ts) includes roster changes, mobile preview, restoration and undo.

## Phase 25 room use and foot traffic

[Floor activity](../live/FloorActivity.tsx) is an optional layer on the full Observatory mini-map. The [sampler](../live/usage.ts) counts observed person-time inside each room outline and tile entries from consecutive ground positions. It ignores hidden tabs, long gaps, scene switches and teleports. Only the last frame is held for comparison. Aggregates are separated by floor and discarded on clear, exit, layout change or account change. The dashboard stays compact. [Tests](../live/usage.test.ts) include stationary agents, missing markers, recesses and repeated room IDs.

## Phase 26 workflow project rooms

[Project rooms](../live/projects.ts) groups live runs by workflow ID, respects authored run and workflow bindings, and offers one shared room per project with a preference for matching team floors. Other work can continue remotely. [Simulation](../live/simulation.ts) prefers reachable project tables for paired handoffs and review furniture for approvals. All contacts still pass the existing occupancy and path checks. [Tests](../live/projects.test.ts) cover reservations, simultaneous projects and release.

## Phase 27 furniture composition

[Selection](../generation/furnishingNeeds.ts) rejects incomplete setups, favors a matching main surface and varies accessories among suitable assemblies. [Accents](../generation/roomDecorations.ts) align wall boards with planning tables and artwork with sofas when door clearance allows. **Decorate only** uses the normal path, occupancy and clearance checks while skipping moves and full setups. [Tests](../generation/furnishRoom.test.ts) cover incomplete catalogs, matching desks and exact furniture retention.

## Phase 28 living environments

[Local sky](../live/environment.ts) follows the browser clock outdoors. [Garden weather](../live/GardenWeather.tsx) adds current conditions on request. [Atmosphere](../live/Atmosphere.tsx) anchors pixel lights to the existing lamp sprites. [Tests](../live/environment.test.ts) cover legacy settings, daylight and weather codes.

## Phase 29 campus and outdoor paths

[Campus planning](../generation/campus.ts) groups consecutive maps into buildings. Existing map order, geometry and permanent stations stay intact. A building boundary converts reciprocal stair landings into a pair of gates. [Travel](../live/floorTravel.ts) uses the original collision checks and reserves a five-second outdoor leg between gates. The [campus map](../live/Campus.tsx) shows actual crossings, the selected building and local weather. Agents resume indoors at the receiving gate. [Tests](../live/floorTravel.test.ts) include return trips and interruption by work. [Browser checks](../../../e2e/observatory.spec.ts) cover draft undo, cross-building visits and camera follow.

## Phase 30 interactive grounds

[Grounds](../world-sim/grounds.ts) uses tile costs, walkable lawns, dedicated gates and checked amenity contacts. The [editor](../components/CampusPlanner.tsx) previews every tile change. The [garden trip](../live/gardenTrip.ts) keeps the home seat reserved and yields to work. Browser coverage includes arrows, zoom, undo, garden follow, mobile and crossing between buildings.

## Phase 31 campus generation

[Campus generation](../world-sim/generate.ts) ranks buildings by desk count and places the busiest near the central green. Choose a courtyard or a woodland walk, review the proposed outdoor replacement and edit it before applying. Floor IDs, room contents and order are unchanged.

## Phase 32 shared facilities

The [facility chooser](../live/FacilityVisit.tsx) offers a cafeteria, exercise station and games table alongside garden furniture. The [group planner](../live/gardenTrip.ts) books every participant before departure. These are local activities with no chat messages or workflow side effects. The shared activities setting works with local availability and needs no conversation service.

## Phase 33 daily routines

[Daily routines](../world-sim/routines.ts) are optional in My views. The scheduler checks quiet time, local hours, weather, work and existing reservations. A shared lunch waits for at least two idle people. The scheduler keeps no activity history.

## Phase 34 interactive objects

[Object switches](../world-sim/objects.ts) let a viewer override automatic lamp lighting or close and reopen a facility. The map animates water, gym weights, cafeteria steam and table tennis with reduced motion support. Facility settings are local to this browser, account and world. An in-use object stays available until its party returns.

## Phase 35 workplace optimization

[Observations](../live/observationBrief.ts) summarize room totals after 30 seconds. Review in builder shares only qualifying room totals for this tab, viewer and exact world for ten minutes. The optimizer protects used rooms and can add a second frequently used facility to a free room. The normal draft review, desk checks and undo still apply.

## Phase 36 simulation engine

The [portable TypeScript package](../world-sim/README.md) exposes layout generation, routing, group reservations, routine selection, object switches and room demand through a [single entry point](../world-sim/index.ts). Run `npm --prefix modules/observatory/world-sim run demo` from the repository root. The [standalone lunch](../world-sim/example.ts) and the [live camera](../live/Campus.tsx) use the same journey timing. The host handles work, seated agents, rendering and storage. No app dependencies, credentials or asset catalogs are needed to build the package.

[Engine tests](../world-sim/journey.test.ts) cover staggered departures and separate spots at the counter. [Travel tests](../live/floorTravel.test.ts) cover work interruption, reservations and desk returns. [Browser checks](../../../e2e/observatory.spec.ts) exercise reversible edits, a shared lunch, object state after reload, camera follow, mobile viewing and review without publishing.

## Phase 37 agent activity and responsibilities

Select an agent in the Observatory to see their role, responsibilities, current step, reason and destination. The [agent brief](../live/agentBrief.ts) distinguishes observed room, planned destination, settled activity and delayed updates. [Live assignments](../live/activity.ts) reconcile the workflow snapshot with later step, handoff and approval events. They never turn an instruction, event payload or task description into display copy.

[Regression checks](../live/SelectionDetails.test.tsx) cover arrival, work interruption, missing data and privacy. The [browser scenario](../../../e2e/observatory.spec.ts) follows a scheduled task into review and back on desktop and mobile without acting on the request.

## Phase 38 walking and seating

The [planner](../live/floorTravel.ts), [renderer](../engine/rendering/stride.ts) and [outdoor journeys](../world-sim/journey.ts) use the same 385 ms step. A shorter approach to a chair takes less time. Sofa occupants slide from the aisle to the cushion without moving the collision tile. Reduced motion skips the slide. Nearby [walkers](../live/walkerSpacing.ts) separate visually while reserved places stay fixed.

Gate crossings use the saved paths. Shared lunches wait up to 35 seconds beyond the first arrival. Work still interrupts a visit immediately. [Travel tests](../live/floorTravel.test.ts) cover unequal routes, delayed frames, busy guests, return lanes and permanent desks. Test a two-person lunch, pan, follow and switch to a mobile viewport before the return.

## Phase 39 workflow connections

[Workflow connections](../live/WorkFlow.tsx) shows incoming, current and possible next steps for the selected run in the full view. Named participants with a floor can be followed across levels. A requested or completed handoff is shown separately from configured edges. Unresolved ownership or ambiguous task changes suppress stale dependencies. [Tests](../live/WorkFlow.test.tsx) cover cycles, duplicate edges, missing nodes, fresh transfers and privacy.

## Phase 40 needs attention

[Needs attention](../live/Attention.tsx) ranks pending decisions, input and event waits, paused work and failures among recent runs. A linked decision appears once. Multiple decisions on one run remain independent. Inspect a row or open its [existing review surface](../live/workPath.ts). Delayed feeds suppress queue links. No payloads, stack traces or inline decisions appear. [Tests](../live/Attention.test.tsx) verify routing, deduplication and recovery.

## Phase 41 automatic camera framing

The opt-in tour uses [view geometry](../engine/rendering/liveCameraGeometry.ts) to hold two visible handoff participants in frame, widen idle scenes and bring a review closer. Travel time scales with distance. New events for the same agent restart the shot. [Camera tests](../engine/rendering/liveCamera.test.ts) protect manual views and saved preferences. The browser check covers automatic review framing and returning control to the user.

## Phase 42 roster performance

The [agent index](../live/agentIndex.ts) resolves the mini-map marker and priority work in a single pass per collection. The simulation and floor travel use the same selection rules. Run `OFFICE_BENCHMARK=1 npm run test -- modules/observatory/live/agentIndex.test.ts` to compare identical lookups. Local median milliseconds per batch across 15 samples of five runs, including index construction, for 30, 300 and 1,000 agents were 0.015 → 0.006, 0.372 → 0.049 and 4.281 → 0.120. These timings cover lookups only. The regression check compares results independently of machine speed.

## Phase 43 placement and walking paths

[Placement guidance](../engine/world/placementGuide.ts) checks collision footprints against connected walkable tiles, stairs, doors and agent positions. Preview and drop use the same candidate. [Tests](../engine/world/placementGuide.test.ts) cover disconnected aisles and room boundaries. The browser test rejects a blocked reception aisle, aligns a plant in the Common Work Area, moves it and undoes the move.

## Phase 44 activity replay

[Recent activity](../live/WorkHistory.tsx) can replay up to 32 known milestones for the selected run. Playback has no command, storage or camera access. [Tests](../live/WorkHistory.test.tsx) cover new arrivals, account changes, reduced motion, backgrounding and end of playback.

## Phase 45 floor insights

The optional mini-map layers show peak room occupancy, observed handoff time and sustained sharing of a tile. [Sampling](../live/usage.ts) keeps one previous frame. Per-floor totals contain no identities or conversation content. [Tests](../live/usage.test.ts) distinguish handoffs from idle groups and exclude interrupted or split meetings. Builder review still receives room totals only.

## Phase 46 — Workspace and Runs

[Workspace](live-office.md) owns the interactive office. [Selection](../live/useOfficeChoice.ts) restores a stable person or execution and the last floor within the current tab. The [run inspector](../live/useRunFocus.ts) can load a run outside the recent list without changing the boards. Runs shares account-scoped workflows and execution history with Workspace and retains all execution and review actions.

For a signed-in development environment with live data, set `OBSERVATORY_LIVE=1` and `E2E_FRONTEND_URL` to the frontend URL. Run `npm run test:e2e -- e2e/observatory-navigation.spec.ts --workers=1`. The check needs a seated agent and a finished run with at least two supported milestones. Controlled travel and approval transitions are covered separately in `e2e/observatory.spec.ts`.

Further outdoor art is deferred until new assets are available.
