# Observatory visual review

Run from the frontend root with its lockfile dependencies and Playwright Chromium installed.
No application server, account, backend, or saved layout changes are needed.

```sh
node modules/observatory/visual/run.mjs
```

Open `tmp/observatory-visual/index.html` to compare the empty and occupied floors,
see room counts, and inspect the catalogue sheets at native resolution. The report
links to `review.json` for room coordinates, object IDs, and findings. Only files
linked from the latest report belong to that run.

## How the checks work

- The harness renders the published building with the product's Phaser Canvas renderer,
  registry, interactions, and stair artwork. It freezes animation and hides text for
  repeatable pixel comparisons. Local image requests are intercepted in Chromium.
- Each floor has two lossless references. The comparison reports the affected rooms
  or shared space and highlights changed pixels in pink. A resized scene shows
  both images. Missing and removed captures also fail the run.
- Placement checks validate joins, source crops, linked surface heights, contact
  points, chair direction, doorways, connected aisles, workstations, and stairs.
  The occupied pass places a neutral agent at each seat and checks the local
  pixel contribution of the agent and chair layers separately.
- Composition prompts flag room centres left open, underused rooms, and tight
  circulation. They are advisory because clear space can be intentional.
  Geometry and navigation problems fail even in preview mode.
- The local `matrix.ts` supplies the product-specific inventory. When available,
  it adds all viewer themes, mixed rooms on each floor pattern, themed setups,
  fixture recipes, and authored tabletop heights. A sheet groups catalogue entries
  in reading order. The report lists the names in that order.
- These are static checks of the bundled layouts. They do not simulate live work,
  validate every animation frame, or exhaustively permute every possible building.

## Motion review

```sh
node modules/observatory/visual/run.mjs --motion
```

Open `tmp/observatory-motion/index.html`. Expand a sheet and read each row
left to right. If pixels change, the reviewed, current and difference rows
line up. A resized sheet links to the complete earlier image. The JSON includes
contact IDs, animation names, chair travel, frame regions and validation errors.

- Each floor gets a continuous walkthrough that visits every room, individual
  seats, available examples of furniture actions and any appliance controls.
  The last stop returns to the starting contact and holds the pose.
- A second run sends two walkers through a shared opening in both directions.
  Checks cover progress, clearance, collisions and return. Each adjacent pair
  of office levels exchanges visitors and brings both home. Single-floor
  presets are temporarily paired with the normal stair allocator.
- Phaser advances in fixed 60 ms ticks with synthetic residents. Movement,
  interaction, floor transitions and rendering use the local production code.
  The reports sample specific poses and do not connect to the live backend.
  Use the static review as well for whole-floor and catalogue coverage.
- For a preview use `--motion --preview`. Review the sequences and copy only
  approved WebP sheets into this product's `motion-references/` as described
  below. Keep one shared sheet per preset. A versioned motion sheet takes
  priority if the renderer for an older office changes a preset too.
  Re-run without `--preview` to check repeatability.

## Workday replay

Run `node modules/observatory/visual/run.mjs --workday` and open
`tmp/observatory-workday/index.html`. Use `--workday --preview` to inspect
new sheets before copying reviewed images to `visual/workday-references/`.
Scores and timing stay in the local report. Only the pixels are compared.
Expand the 09:00–17:00 summary to see a separate 30-visitor study of
each floor, its movement heatmap, busiest destinations and suggestions.
The JSON includes per-station totals under `captures[].metrics.shift`.
Use Building studio for the combined multi-level study.

- The synthetic event stream exercises work recall, handoff (shared or remote),
  an approval and completion. The existing stair scheduler also has to recall
  a guest and release the trip. See `review.json` for the phase sequence.
- Separate strips race two requests for one real contact, then interrupt a
  three-person aisle crossing. The trajectory checks run between frames.
  Steps count grid changes during these strips. Waits count agent-pulses.
  Detours count additional waypoints after stalls, excluding ordinary pathfinding.
- The planner runs 11 pulses for each roster, then assigns work to everyone.
  Standing counts agents without a dedicated desk. Visitors are distinct break
  participants. Pulse timings exclude setup and the final recall. Total time
  includes both. These timings depend on the machine and concurrent processes.
- The largest roster is also rendered. Interrupt its staggered break wave after
  16 fixed steps, verify each stride and require every resident back at their
  assigned home. The report separates actual walkers from planned visits.
  The test does not require all 24 agents to leave their desks at once.

## Reviewing a deliberate change

1. Run the comparison first. Inspect both poses, the affected room or fixture,
   and any highlighted differences. Check seat alignment, seams, support, and access.
2. Use `node modules/observatory/visual/run.mjs --preview` to render without
   comparing references. Neither command writes to `references/`.
3. Copy only the individually reviewed WebP files from the report directory
   into this product's `references/` using the exact filenames. Office and setup
   images use the published layout version so different releases can coexist.
   Retire obsolete sheets for the active version explicitly. Keep each
   product's art and derived images in its own repository.
4. Run the comparison again. For unexpected widespread diffs, check the locked
   Chromium build and graphics environment before changing any references.

Run the focused checks with `npm test -- modules/observatory/visual` and
`node --test modules/observatory/visual/compare.test.mjs`.
