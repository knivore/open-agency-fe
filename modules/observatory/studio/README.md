# Building studio

Open **Observatory Builder → Setup library → Building studio**. The studio loads on demand. Its local previews never start workflows, use conversations, change approvals, assign real agents or publish a building.

This edition uses the bundled Open Agency office pack. The studio reads only this application's asset registry.

## Walk through an inspection

1. **Playtest** counts issues throughout the building. Pick a level, then a room or interaction. Green shows the path from the local arrival point. Orange shows how many tested routes cross a tile. Red marks isolated floor space. Routes reserve other seats and use the entry and exit columns of each flight separately. Chair checks require the selected seat. Artwork checks use sprite bounds, known desk finishes, linked pieces and facing tags. Inspect the actual preview for slicing mistakes the catalog cannot describe.
2. **Preview repair** compares the current floor with a proposal for a supported issue. Repairs include joining missing desk sections, aligning a monitor, adjusting chair positions, opening a clear doorway and moving an unassigned group. A proposal must resolve the issue without losing a working contact or introducing another issue. **Show on canvas** opens the selected level and focus. **Apply to draft** creates a normal undoable edit.
3. **Designer** starts with a library setup, picked canvas pieces or an empty stage. Add artwork, choose the furniture role, attach pieces to a parent, and adjust tile and pixel offsets. Preview idle and occupied states, play or step through frames, and save a named copy. Movement, actions and artwork depend on the installed pack. Placement is checked again in the destination.
4. **Rooms** saves relative positions, attachments and independent furniture groups. Placement keeps the destination room, walls and doors. It requires an empty room and checks the resulting building. Agent and workflow identities stay out of the template.
5. **History** keeps named checkpoints. Compare levels, furniture and room or roster changes before restoring a complete draft. Restore uses the current publication identity and version. Publication remains a separate action.
6. **Workday** starts with an anonymous 09:00–17:00 schedule. Choose a visitor count and run it. Select **Custom rounds** for explicit round, gap, stay and cutoff controls. Blue dots show visitors. Switch levels or step through the timeline. **Movement** counts tile entries, **Occupancy** counts time including stops, and **Queue points** marks the first conflict on each delayed departure attempt. Inspect **Building review** for room visits, desk capacity, delays, diversions and quieter alternatives. Locate a station in an editable draft to review its placement. The simulation never moves it. Check Playtest for disconnected routes before interpreting return counts.

### Live room use

In the office directory, open **Browse → Room use → Furniture use**. The local observer counts a visit after two consecutive samples at the requested contact. The room total includes time spent walking. A steady desk occupant or a single long visit cannot prompt a duplicate station. Recommendations use at least 30 seconds of observation and repeated visits. **Review in builder** shares only the existing short-lived room totals for the published office. Switching off observation clears the floor history.

Room collections and checkpoints are local to this browser, signed-in account and building. The maximum is 48 rooms and 12 checkpoints, subject to browser quota. A failed write leaves the previous collection intact. Reopen the studio after editing from another tab. Setup copies use the existing account setup library. Unsaved editor previews are temporary.

## Verification and reuse

- Run `npm test -- modules/observatory/studio modules/observatory/world-sim/day.test.ts` from the frontend root.
- Run `npx playwright test e2e/observatory-studio.spec.ts` against a local development frontend with dev sign-in. The test substitutes a damaged local layout and intercepts publication.
- See [the simulation package](../world-sim/README.md) to benchmark larger rosters or replay a route export in another application.
