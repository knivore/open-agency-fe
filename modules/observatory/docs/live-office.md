# Live office

The dashboard and Observatory share the same roster, camera and movement planner. The dashboard opens on an occupied room and keeps controls off the canvas. Use the Observatory title to open the full floor.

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

The actions represent workflow state. A character's physical position is simulated locally. Only an explicit source and target handoff can bring two agents to a shared table. A short exchange can finish before they arrive. Cross-floor handoffs and unavailable seats use a remote exchange. Idle trips are staggered. A blocked path waits for a free route.

For a regression check, run the Observatory, dashboard, run, review and route tests, then try these interactions on desktop and touch.

1. Check pan, pinch, room focus and manual takeover on both pages. Verify zero in-office controls on the dashboard.
2. Follow a test workflow from one agent to a second on the same floor and a third on another level. Confirm the approval indicator, the correct review destination, resumption and completion.
3. Save a view and two favourites. Reopen them across floors and verify isolation with another test account. Repeat with reduced motion.
4. Verify the tracked asset inventory and run the asset registry tests. Record whether the browser used fixture data, an isolated native execution or an authenticated deployment.
