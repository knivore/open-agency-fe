# Live office

In Advanced mode, open **Observatory** for the live office at `/workspace`. The `/observatory` link opens the same workspace. **On this floor** follows agents as they change floors. Choose a name to open that agent’s desk.

Select **Receptionist** on Level 1 or the **Office directory** sign in the meeting room on Level 2. Choose **Browse** for agent details, workflow connections, pending decisions, replay and the mini-map. If the shortcut is out of view, pan back, pinch to zoom out or press **Home** with the camera focused. Keyboard users can also tab to either shortcut.

The workspace summary and wall boards use the same live work, review and schedule data. Selecting a summary opens its board on the current floor or takes you indoors from the garden. If the fixture is missing, the office checks the other floors and falls back to opening the queue directly. Selecting a summary never submits an approval or starts a run.

See the [furniture roadmap](furniture-roadmap.md) for setup editing, idle interactions,
placement rules and verification steps.

## Move between Runs and Workspace

From a run, choose **Locate in workspace** to follow the current assignment. As work changes hands, the camera follows the next assigned agent. Selecting an agent directly keeps the camera on that person instead. **Pause follow** holds the camera in place while the inspector stays open. Returning to Workspace in the same tab restores the selection and floor for your account and current theme. A direct link can override them. Close the selection or pan to take control.

For a finished run, **View replay in workspace** opens its recorded activity, including runs older than the recent list. Choose **Replay activity** when two or more milestones are available. Use **View run** for the complete record. Playback does not rerun work or make approval decisions.

Bookmarks for `/observatory`, `/runs?view=office` and `/runs?view=observatory` open Workspace. They retain the focus and floor and leave list filters behind.

## Understand an agent’s activity

Select an agent on the floor or in **Agents**. The inspector shows current work and why it needs attention, followed by the role and responsibilities available in the agent profile. **Now in** uses the observed position. **Heading to** shows the intended destination until the agent settles. A permanent workstation can be on another floor. **Updates delayed** means the live feed needs to refresh.

Select active work to see the incoming steps and possible next steps. These are workflow connections. Only the handoff line reports an observed transfer. Select a colleague’s name and floor to follow them.

**Needs attention** appears on the full view when decisions, waits or recent failures need inspection. Select the title to locate the work. **Review** and **View run** open the existing workspaces. Approval remains an explicit action there.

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

## Optimize a building

In the builder, choose **Setup library → Optimize building**. Check the active roster, desk usage and **Department capacity**. Choose up to two spares per team. Open **Room protection** to keep additional rooms in service for this review. Assigned desks, workflow rooms and authored agents are protected automatically.

**Preview optimization** can reuse a vacant department office, furnish an empty generic room or put unnecessary top floors into reserve. Review each stored floor, trace routes and compare distances. The totals estimate one visit per seated agent to each available facility type, measured between room entrances. They describe the proposed layout, not observed activity.

**Apply optimization to draft** is one undoable change. **Preview restoration** brings back the next stored floor intact. Expansion can also reuse reserve floors. A fresh replacement building replaces the reserve too. Roster or seating changes invalidate the preview. Deployment remains separate.

## See room use and foot traffic

On the full Observatory mini-map, change **Live agents** to **Room use** or **Foot traffic**. Warm colors show the most used areas on this floor. A person-second means one visible agent spent about one second there. Select one of the busiest rooms to focus the camera. Foot traffic counts arrivals on observed tiles, so standing still adds no traffic.

Only the visible floor is sampled. Switch floors to compare observations collected during this session. **Clear activity** starts over on every floor. Choosing **Live agents** or leaving the page discards raw counts.

After 30 seconds of visible use on a floor, choose **Review in builder** to pass qualifying room totals to **Optimize building**. The builder can read them for ten minutes in the same browser tab, signed-in account and matching world. A changed draft can prevent a match. No names, paths or messages are sent. Expand **Room protection** for average occupancy and tile arrivals. The preview preserves busy rooms and may suggest a second pantry, lounge or meeting room on a busy level if a suitable empty room exists. **Discard observations** clears this summary. Check the proposed changes before applying them to a draft. Deploy separately.

## Project rooms

When workflows are active, **Project rooms** lists their runs in the full Observatory. Select the room to focus its floor or a run to inspect it. An explicit room binding takes priority. Otherwise the office offers a suitable shared space, favoring the floor where the team works. Runs without an available room stay remote.

Handoffs and reviews prefer reachable furniture in the project room. Agents keep their workstations. A busy table or a remote participant can use the usual fallback. These temporary reservations disappear with the active runs. They have no effect on execution or approval decisions.

## Decorate a furnished room

Drag a palette item over the floor to check its footprint and grid coordinates. Green shows the proposed placement. “Aligned to” means the preview moved to a clear adjacent tile in the same room. Red explains what blocks the drop. Keep stair and doorway landings clear and choose a different tile if an aisle would be cut off.

Choose **Setup library → Furnish room → Plan → Decorate only**. Select a room and use **Open**, **Balanced** or **Detailed** to try up to one, two or three accents. Review current and proposed layouts before applying. Every existing object stays in place. A room with no safe gaps can remain unchanged.

## Lighting and weather

The office keeps a constant light level. In **Builder → Setup library → Campus**, set **Lamp defaults** to **Auto**, **On** or **Off**. Auto lights occupied desks during work and garden lamps at dusk. Tap a bulb to override its setting. **Directory → Browse → Reset indoor lamps to automatic** clears indoor overrides.

The garden follows your device clock. **Local weather** in the same builder section is off by default. If you enable it, opening the garden asks your browser for permission to use your location. The garden sends coordinates rounded to one decimal place to [Open-Meteo](https://open-meteo.com/) and refreshes conditions every 15 minutes while visible. Turning it off clears the location and reading. Only the preferences are saved for your account on this browser. If weather is unavailable, the garden uses the clock alone. Reduced motion keeps the weather still.

## Create and visit a campus

Choose **Setup library → Campus**. Name each floor’s building, keeping the floors of each building together. For example, use Main, Main, Studio for two levels in Main and a single level in Studio. **Join all levels** puts them back into Main. Existing room and furniture IDs stay intact. Review the garden path and apply to the draft, then deploy separately when ready.

Use **Generate grounds** for a **Central courtyard** or **Woodland walk**. Buildings with more workstations get first choice of positions near the commons. Choose a landscape tool and select a tile, or use arrow keys and Enter. Moving a building clears paving under it. Move other obstructions first. Keep each entrance connected and leave space beside amenities. **Reset grounds** removes pending outdoor edits. **Apply campus to draft** is undoable.

The garden exit is on Level 1. Take the stairs down and use the green **EXIT** door or **Directory → Campus**. Tap a building to enter its first level. Stairs connect levels in a building and gates connect neighboring buildings. Agents walk each route at the indoor pace. Guests wait for the last arrival before starting their shared break.

Drag to move and pinch or scroll to zoom. Select a facility to inspect it. Tap clear ground to dismiss the selection. With the keyboard, use arrows to pan, plus and minus to zoom and **Home** or **0** to fit the garden. Use **Tab** and **Enter** to activate buildings and objects. **Escape** returns to the previous indoor view.

New default grounds connect the shared facilities with a paved terrace. An unpaired building gets a courtyard with a pergola and seating. Saved landscaping stays in place.

## Shared garden breaks

Select an idle agent, choose **Garden activity**, optionally choose a **Garden companion** and select **Visit garden**. The camera follows the selected visitor outside and back. The selected agent’s status shows the activity on arrival and switches back when the agent leaves. Lunch, games, workouts and other stops need a reachable spot for everyone. Agents visit for about ten seconds together. Work and approvals take priority. Home seating stays reserved.

In **My views → Garden routine**, choose **Manual visits only** (default), **Daily variety**, **Exercise and games** or **Shared activities**. Automatic outings require an online view, motion enabled and at least 30 seconds of idle time. They run between 07:00 and 21:00 local time with lunch between noon and 14:00. Rain or snow favors shelter. Shared activities require at least two available visitors. Garden activity is a local simulation. It creates no chat, work items or approval decisions.

Tap a garden lamp to switch it. Tap it again to return to the default setting. Select a free facility to close or reopen it. A booked facility stays open until its visitors return. The browser remembers facility closures for this account and world. Routines use the signed-in account’s saved views.

See the [simulation package](../world-sim/README.md) for the standalone two-person lunch example.

## Read the floor activity report

Switch the mini-map from Live agents to room usage or traffic. Room usage shows person-seconds, the highest simultaneous occupancy and the room with the most observed handoff time. Both agents must be at their meeting spots. Traffic counts tile entries and highlights the tile with the most accumulated time shared by two or more stationary agents. A shared tile suggests an aisle worth checking.

Only the displayed floor is sampled while the tab is visible. Background time, long gaps and private conversations are excluded. Clear activity resets every floor. Switching to Live agents stops measurement and discards it. The optional builder review receives the same room totals as before.

## Replay a run

In Browse, select a run with two or more milestones. Under Recent activity, select Replay activity. Step through events in order or press Play for a fixed pace. Reduced motion keeps the manual controls. Exit replay returns to the latest activity. This is a local view of recorded milestones. The run continues independently.

## Camera

Automatic framing includes both visible participants in a handoff and moves closer for approvals. Longer camera moves take up to 950 ms. Choose a room, pan or zoom to take over. Automatic shots are temporary and never replace your saved view.

- Choose **Browse** from **Receptionist** or **Office directory** for selection details and **My views**. Close the panel to return to the canvas.
- Tap a room or agent to focus. Drag to pan. Pinch to zoom around your fingers. On a dashboard, click inside the office before using the wheel to zoom.
- With the office focused, use the arrow keys to pan, plus and minus to zoom, Home to fit the floor, and Page Up or Page Down to switch levels.
- Choose **Auto · Follow activity** on the Observatory or press **D** with the camera focused. Priority goes to approvals and handoffs. Pan, zoom or make a selection to take over. Reduced motion disables automatic direction, walking and ambient animation.
- Select an **Active work** entry to follow that run across agents and floors. Selecting an agent instead stays with that person. Recent activity keeps up to 32 milestones per run. Open the run for full details. Review links open the existing inbox or run approvals tab, where decisions require explicit confirmation.

## Personal views

In **My views**, favourite a room or agent, or name the current framing and save it. A named view remembers a location and zoom. An agent favourite follows the person.

The last camera position stays in browser storage separately for each account, page and level. Favourites and views use the signed-in account on the server. This app supports only the published office. Set `AGENCY_OBSERVATORY_DATA_DIR` to a persistent volume for deployments. The default directory under `.next` can be cleared by a rebuild. Concurrent updates to the same settings use the last successful save.

## Simulation and testing

`live/activity.ts` reduces snapshots and execution events to attributed work. `live/placement.ts` assigns the real roster. `live/simulation.ts` takes a layout, roster, asset metadata, timestamps and work, then returns visual intentions. It has no browser or Phaser dependency. A separate renderer can consume the same intentions. The builder's example agents stay out of live mode.

The actions represent workflow state. A character's physical position is simulated locally. Idle trips are staggered. A blocked path waits for a free route.

### Travelling between levels

Tap the stairs in the office to move one level in the direction of the sign. Page Up and Page Down stop at the ends of the building. Single floors have no stairs. Live layouts derive reciprocal flights from the published floor order. The builder's saved furniture stays unchanged.

In the Observatory, select an idle agent and choose **Visit Level** to follow a round trip to a shared space. Pan to stop following. This visual visit does not start a task or change the agent's assigned desk. Select another idle agent to start a second trip while the first is underway. Each traveller keeps their own destination and home desk. Opposite directions use separate lanes. Travellers headed the same way follow as soon as the landing clears. A fresh handoff between neighbouring levels can send the source agent to join the recipient at a shared table. Short transfers, inaccessible routes, busy agents and reduced motion use the remote exchange. Only the visible floor is rendered. Other floors estimate progress from the path length.

### Idle visits

The office also arranges short visits between neighbouring floors. After at least 14 seconds without assigned work, a traveller may meet an idle colleague at a shared table, visit the pantry or use another free facility. Both people must arrive before a chat begins. The office spaces departures about a minute apart and gives recent participants a 90-second cooldown. An agent already taking a local break stays on that floor.

These visits and greetings are local animations. They create no messages, runs or approvals. Work for either participant ends the break. A guest already on another floor walks back via the stairs, and the home desk stays assigned. New visits pause during connection problems or reduced motion. Single-floor layouts keep their local breaks.

For a regression check, run the Observatory, dashboard, run, review and route tests, then try these interactions on desktop and touch.

1. Check pan, pinch, room focus and manual takeover. Verify signs move with their furniture and that selecting a room or object closes open panels. Open **Runs** from the printer and verify that it shows the records without a second office.
2. Follow a test workflow from one agent to a second on the same floor and a third on another level. Confirm the approval indicator, the correct review destination, resumption and completion.
3. Save a view and two favourites. Reopen them across floors and verify isolation with another test account. Repeat with reduced motion.
4. Verify the tracked asset inventory and run the asset registry tests. Record whether the browser used fixture data, an isolated native execution or an authenticated deployment.
