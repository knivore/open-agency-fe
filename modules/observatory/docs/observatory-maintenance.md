# Observatory maintenance guide

## Where changes belong

| Phases | Responsibility | Entry points |
| --- | --- | --- |
| 57 | Placement and access | `engine/world/placementRules.ts` checks the full setup, chairs, doors, stairs, occupied tiles and aisle connectivity. `placementGuide.ts` suggests nearby alternatives. |
| 58 | Catalogue metadata | `engine/assets/paletteMetadata.ts` classifies the registered sprite and compares cards. Each catalogue owns its visibility filters and ranking. |
| 59 | Runtime | `app/runtimeFloors.ts` assigns workflows to floors. `runtimeAgents.ts` places agents. `ambientActivity.ts` handles idle choices. `runtimeBehavior.ts` contains shared movement and interaction rules. |
| 60–61 | Editing and inspection | `app/useBuilderSession.ts` coordinates tools, placement, selection and history. `components/CanvasInspector.tsx` owns editable fields. `app/SelectionDrawer.tsx` displays runtime details and logs. |
| 62–63 | Canvas and events | `components/ObservatoryGameCanvas.tsx` manages Phaser. `PlacementOverlay.tsx` and the arrangement controls use `engine/rendering/cameraProjection.ts` for pointer and display coordinates. `engine/selection.ts` defines the callbacks. `integrations/streamConnection.ts` handles stream lifecycle and payload delivery. |
| 64 | Edit cost | `draftFloor` copies the edited map. Preserve other maps as immutable snapshots. Treat the shared asset index from `getOfficeAssets` as read-only. |
| 65–66 | Verification | The checks below catch repeated implementations, drift and regressions across supported layouts. |

## Editing rules

Build a placement check once for the current navigation snapshot. Supply the floor with its derived stairs and remove moved items before checking their replacement. Recreate the check after any map edit. A passable seat may be restored under its occupant. A blocking item must leave the occupied tile clear.

A custom collision size takes precedence over the pack's collision rectangle. Resetting it restores the asset default. Keep the override in the render key so the game receives collision changes even when the sprite stays the same.

Submit a successful edit once through `commitEdit`. Keep failed edits visible without changing history. One drag or multi-item placement should undo together.

## Running the checks

From the frontend root, run these commands with the project's dependencies installed.

```sh
node modules/observatory/scripts/check-observatory.mjs
node --test modules/observatory/scripts/check-observatory.test.mjs
npm run typecheck
npm test -- modules/observatory/
```

To check another checkout, append `--compare <other-frontend-root>` to the first command. The comparison reads only the named shared files and normalizes line endings. A mismatch exits with an error. Review intentional product differences before changing the shared list. Keep each product's asset pack, generated registries and theme definitions in its own repository.

The duplication check scans production TypeScript and TSX, excluding tests, generated asset registries and asset and layout data. It reports repeated runs of at least ten substantive lines and 250 characters. It cannot detect every pair of implementations that behave alike.

For browser coverage use the local development sign-in and an isolated draft data directory. Run the Builder tools and Studio Playwright specs, plus the Observatory scenarios covering doorway repairs, room furnishing, generated buildings, undo, and transfers between floors. Run the theme matrix in the frontend that supplies the additional themes.
