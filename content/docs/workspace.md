## Read your workspace

In Advanced mode, [Workspace](/workspace) opens the live Observatory. The first desktop view fits the floor. Phones start closer to reception. Select **Directory → Fit whole floor** to see the building level at any time.

- **Directory → All pages** opens navigation, search and account settings. **Browse** has the floor picker, people, mini-map, activity, seating and **My views**.
- The reception counter shows pending approvals. Select a request and **Review** to open its existing review page. The desk phone opens the main agent controls.
- Select the running count above the desks to find active work. The planning board shows the next scheduled start. The lab monitor opens **Workflow activity**.
- Select **Runs** by the printer for the [run list](/runs). Open a run to inspect the steps, evidence and data. **Locate in workspace** takes you back to active work on the floor.

Signs move with the office. If you change the layout, **Directory** still provides access to all the displays. If the live feed is delayed, check the message inside a display and use **Retry** when available. See [troubleshooting](/docs/troubleshooting).

## Adjust the workspace appearance and navigation

In **Directory → All pages**, choose **Light** or **Dark** under **Appearance**. The choice applies to this browser. If another device looks different, check its own setting and system theme.

If a page is missing, check which modules are enabled on this installation. Some pages only appear when the backend reports that capability. For **Diagnostics**, check your [Profile](/profile) preferences as well.

## Check workflow activity

The **Live** badge on the activity chart means run history is loading normally. **Paused** means it is not refreshing, usually because the browser is offline or the request failed. Choose a time range from the selector. Select a bar to open that run, or select a workflow name to open the workflow.

Run a workflow once and verify that it appears on the activity chart after the next refresh. The page refreshes in the background, so allow a few seconds. **No workflow runs yet** is normal before the first run. See [workflows](/docs/workflows).

## Manage runtime adapters

Open [Runtime](/runtime) to review the execution backends the backend exposes. Each card shows the adapter name, type, description and capabilities.

1. Select **New runtime adapter**. Enter a name, choose a type, and optionally add a description, version, comma-separated capabilities and a JSON object as the config schema. Select **Create adapter**.
2. Use **Edit** to change an adapter. The type cannot be changed after creation. **Delete** asks for **Confirm delete**.
3. Select **Refresh** to reload the list.

The built-in `native` and `crewai` adapters are marked **Protected** and cannot be edited or deleted here. A config schema that is not a JSON object is rejected with a message. **Failed to load runtime adapters** means the backend request failed, so use **Retry**. This page defines adapters only. To choose models, use [Models](/docs/models).

## Work on code

Open [Coding](/coding) to chat with the main agent about one of two repositories. Choose **Open Agency backend** or **Open Agency frontend** under **Repository**. Switching repositories opens that repository's own sessions, and a session from one repository cannot be loaded in the other. **Task mode** offers **Work** and **Plan only**. The mode is sent with each message you submit.

The empty state offers three suggestions: **Review changes**, **Plan a fix** and **Run targeted tests**. They fill the composer without sending, so you can edit them first. The first two ask for read-only inspection.

The **Run evidence** panel sits beside the conversation on wide screens and in a collapsible section on narrow ones. **Terminal** lists approved commands with their exit status and output. **Diffs** lists results that contain a Git diff. If a session worktree was recorded, its branch and path appear at the top. The panel says **Approved commands and their results will appear here** until a command runs, and long output is marked as truncated.

Commands go through review, so approve or reject them in the conversation. To verify a change, check that the command appears under **Terminal** with exit status 0, then read the diff before you keep it. See [permissions](/docs/permissions).

## Watch agents in the Observatory

Select an agent to follow their work. Drag the office to pan. Zoom with the wheel or pinch. With the camera focused, **Home** fits the floor and **Page Up** and **Page Down** change floors. You can also use the stairs.

Selecting furniture or a room clears open panels. To inspect your selection, choose **Directory → Browse**. **Escape** closes the panel. Choose **Directory → Campus** to visit the grounds. **Edit layout** opens the [builder](/observatory/builder).

The floor reflects tasks and reviews from the live feed. Idle walks, breaks and chats are simulated. They do not launch a workflow or record work.

For floor layouts and events, see the module documentation in `modules/observatory/README.md` in the Open Agency frontend repository.

## Check first when it is not working

1. Confirm that you are signed in and that [Assistant](/assistant) answers a text message. See [first conversation](/docs/first-conversation).
2. Use **Retry** on the page. If every panel fails, check that the backend is running and reachable. See [installation](/docs/installation).
3. If the office reports delayed updates, reload the page and check the network connection.
4. Compare with [Runs](/runs) to see whether the data is missing or only the view is stale.
