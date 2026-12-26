# Live office

The dashboard and Observatory share the same roster, camera and movement planner. The dashboard opens on an occupied room and keeps controls off the canvas. Use the Observatory title to open the full floor.

See the [furniture roadmap](furniture-roadmap.md) for setup editing, idle interactions,
placement rules and verification steps.

## Departments and home workstations

In **Observatory → Agents**, search by department, role, name or room. Select a resident to see their home floor, room and station. Choose **Edit seating** to change their department or pin an available workstation. Set both fields to **Automatic** to follow the agent’s role again. These choices affect your office view only. Work routing, capabilities and approvals stay unchanged.

Your dashboard shows the same assignments. A visit to another room or floor leaves the home desk reserved. If all usable desks are occupied, extra residents can stand in an available spot. Add workstations in the builder and publish the layout to seat them.

## Generate rooms for your roster

Open **Observatory → Edit layout → Setup library → Generate building** and set **Plan for** to **Live departments**. The planner reads current staff and the enabled main profile, then applies your saved department choices for this published world. Temporary visitors do not need permanent desks. Choose zero, one or two spare desks per team. Any extra draft characters use flex capacity.

Choose **Preview building** to inspect department sizes, desk counts, walking routes and stairs. The builder refreshes headcounts while this option is open. A changed distribution clears the old preview. **Replace draft building** makes one undoable edit. **Deploy** publishes it separately.

## Expand an existing building

Open **Setup library → Expand building** to see how many desks each team needs. The planner counts reachable seats and checks your saved assignments. Shared offices can use existing shared desks. Choose **Spares per team** to reserve up to two extra department desks for future hires.

Choose **Preview expansion** to see changes by floor. The planner adds linked workstations, extends rooms where there is clear space, and can use empty rooms with generic names. It adds connected floors only for the remaining demand, up to five levels in total. If capacity or access checks fail, the draft stays unchanged.

Use **Trace a room-to-room walk** to inspect the route. **Apply expansion to draft** makes one undoable edit. **Deploy** remains separate. Changes to the roster or saved seating invalidate an open preview. Existing furniture and valid assigned desks stay in place.

## Camera

- Tap a room or agent to focus. Drag to pan. Pinch to zoom around your fingers. On a dashboard, click inside the office before using the wheel to zoom.
- With the office focused, use the arrow keys to pan, plus and minus to zoom, Home to fit the floor, and Page Up or Page Down to switch levels.
- Choose **Auto · Follow activity** on the Observatory or press **D** with the camera focused. Priority goes to approvals and handoffs. Pan, zoom or make a selection to take over. Reduced motion disables automatic direction, walking and ambient animation.
- Select an **Active work** entry to follow that run across agents and floors. Selecting an agent instead stays with that person. Recent activity keeps up to 32 milestones per run. Open the run for full details. Review links open the existing inbox or run approvals tab, where decisions require explicit confirmation.

## Personal views

In **My views**, favourite a room or agent, or name the current framing and save it. A named view remembers a location and zoom. An agent favourite follows the person. Lighting defaults to Day. Local time switches to Night from 19:00 to 07:00 in the browser's time zone. Ambient light is optional.

The last camera position stays in browser storage separately for each account, page and level. Favourites, views and lighting use the signed-in account on the server. This app supports only the published office. Set `AGENCY_OBSERVATORY_DATA_DIR` to a persistent volume for deployments. The default directory under `.next` can be cleared by a rebuild. Concurrent updates to the same settings use the last successful save.

## Simulation and testing

`live/activity.ts` reduces snapshots and execution events to attributed work. `live/placement.ts` assigns the real roster. `live/simulation.ts` takes a layout, roster, asset metadata, timestamps and work, then returns visual intentions. It has no browser or Phaser dependency. A separate renderer can consume the same intentions. The builder's example agents stay out of live mode.

The actions represent workflow state. A character's physical position is simulated locally. Idle trips are staggered. A blocked path waits for a free route.

### Travelling between levels

Tap the stairs in the dashboard or Observatory to move one level in the direction of the sign. Page Up and Page Down stop at the ends of the building. Single floors have no stairs. Live layouts derive reciprocal flights from the published floor order. The builder's saved furniture stays unchanged.

In the Observatory, select an idle agent and choose **Visit Level** to follow a round trip to a shared space. Pan to stop following. This visual visit does not start a task or change the agent's assigned desk. Select another idle agent to start a second trip while the first is underway. Each traveller keeps their own destination and home desk. Opposite directions use separate lanes. Travellers headed the same way follow as soon as the landing clears. A fresh handoff between neighbouring levels can send the source agent to join the recipient at a shared table. Short transfers, inaccessible routes, busy agents and reduced motion use the remote exchange. Only the visible floor is rendered. Other floors estimate progress from the path length.

### Idle visits

The dashboard and Observatory also arrange short visits between neighbouring floors. After at least 14 seconds without assigned work, a traveller may meet an idle colleague at a shared table, visit the pantry or use another free facility. Both people must arrive before a chat begins. The office spaces departures about a minute apart and gives recent participants a 90-second cooldown. An agent already taking a local break stays on that floor.

These visits and greetings are local animations. They create no messages, runs or approvals. Work for either participant ends the break. A guest already on another floor walks back via the stairs, and the home desk stays assigned. New visits pause during connection problems or reduced motion. Single-floor layouts keep their local breaks.

For a regression check, run the Observatory, dashboard, run, review and route tests, then try these interactions on desktop and touch.

1. Check pan, pinch, room focus and manual takeover on both pages. Verify zero in-office controls on the dashboard.
2. Follow a test workflow from one agent to a second on the same floor and a third on another level. Confirm the approval indicator, the correct review destination, resumption and completion.
3. Save a view and two favourites. Reopen them across floors and verify isolation with another test account. Repeat with reduced motion.
4. Verify the tracked asset inventory and run the asset registry tests. Record whether the browser used fixture data, an isolated native execution or an authenticated deployment.
