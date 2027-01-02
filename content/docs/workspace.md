## Read your workspace

Choose **Voice** to talk with the Main Agent or **Workspace** to work on a page with the assistant in the corner. Both homes use the same conversation. In Voice, choose **Open a page** from Voice options to inspect a page without leaving the call. Minimize the window to return to Voice.

Voice keeps one conversation with your Main Agent. Choose **Voice options → Activity and teams** or say “Show my team” to see the available workflows, members and runs. When a reply links to a workflow, its agents appear around the microphone. Select a name to see their role. **Assigned** means the agent belongs to that workflow. **Working** and handoffs appear only when confirmed by the run. If several teams are listed, choose a workflow name to see its agents.

Each agent has a colored ring. **Speaking** follows the recorded author of the reply playing now. A working agent can stay active while another speaks. To inspect details, say “Show progress”, “Show the handoff”, “Show the result” or “Show Nora’s work” using a team member’s name. You can also select a member and choose **View agent**. Say “Close window” or press Escape to go back. These requests leave the call running.

Under **Profile → Browser preferences → Hands-free voice**, enable spoken replies and interruptions if you want to talk while the agent answers. With wake mode enabled, say “Hey” and your Main Agent’s name, then your request. You can continue without repeating the name for 10, 30 or 60 seconds. The microphone checks for the wake name on this device during standby. Hiding the tab pauses listening.

In Voice, try “Show the transcript”, “Open Workflows”, “Go to event 2” in an open recorded replay, or “Close everything” to dismiss page windows. An event number refers to the recorded sequence. A request to leave unsaved work can still require confirmation.

Say “Go to standby” to return to wake detection. In continuous mode there is no wake detector, so this turns voice off. Say “Turn voice off” or use the visible control to release the microphone. Starting again requires an explicit action.

### Follow work into Chat

1. Select work at a desk and expand **Recent activity**. **Replay from here** opens a recorded event in Runs. Office playback only steps through the visible milestones.
2. Choose **Continue in Chat** on a saved workflow task, pinned graph event or replay step. Inspect the source link beside your draft. In Voice, the page stays minimized in the dock.
3. Type a question or choose **Remove reference** to keep writing without attaching that source. Selecting the source never sends a message or approves a request.

Private desk messages stay in that desk conversation. **Assign task** creates a separate run with its own timeline. Idle activity has no execution history.

Choose **Workspace** in the top navigation or open [Observatory](/workspace) to see **Agents at work**. **On this floor** lists the agents currently on the visible floor and what they’re doing. Select a name to open the same view as selecting the agent in the office. Select **On this floor** to collapse the list and enlarge the canvas. Select it again above the canvas to reopen the list. On phones, the control stays below the office.

Select the current work, an approval or **Next run** to focus its board and open the details. Close the board or press **Escape** to return to the whole floor.

On smaller screens, open the left menu from the top bar. Look for a gold pixel glint on the furniture you can use. With reduced motion turned on, the glints stay still. Select **Directory → Fit whole floor** to see the building level at any time.

- Select **Receptionist** behind the counter on Level 1. She’ll welcome you and show you where to go. Upstairs, select the blue **Office directory** sign in the meeting room. **All pages** opens navigation and account settings. Search and notifications are in the top bar. **Browse** has the floor picker, people, mini-map, activity, seating and **My views**.
- The executive whiteboard downstairs and the project board in the upstairs war room show pending approvals. Select a request and **Review** to open its existing review page.
- Select another agent or their assigned desk to see current work, recent activity and a text chat. Select a task or activity to open the run or review. Completed exchanges are saved to your account. Reopen the agent or desk to continue, or select **Show earlier messages** to read older replies. Agents defined only in a workflow have a separate thread for that workflow. The agent’s model receives your message, up to four recent exchanges and a short summary of the displayed work. The workspace default model is used if the agent has no assigned model. Dedicated workers such as the embedding agent show activity without accepting messages. Chat only sends messages. For independent agents that support tasks, choose **Assign task**, check the available tools, describe the work and select **Start run**. Include all instructions in the task. Earlier chat messages are excluded. The agent appears on the live work board and the saved reply links to [Runs](/runs). Tasks can use only the tools listed for that agent and model, with the usual approval checks. Agents without tools can produce text. For a workflow-only agent, start the original workflow to retain its rules. The desk checks the current model profile and, for local Ollama models, reported capabilities. The desk checks the configured model when you open it, once a minute while it stays open, and before sending chat or starting work. **Recheck** refreshes the status without sending a prompt. **Unavailable** blocks new messages and assignments while keeping history and approvals accessible. **Unverified** means the provider did not confirm availability and may still reject a request. A listed model can still encounter rate limits or permission errors. Under [Models](/models), edit a preset’s **Desk access** to choose **Automatic**, **Chat and tasks**, **Chat only** or **Activity only**. This applies to all agents using the preset and cannot override model limitations.
- Select the desk in the **Executive Work Room** to open **Main Agent** controls, even when the agent is away. Select the agent directly to open chat. To use the microphone, choose **Start voice** at the desk. To stop, expand the agent in the corner and select **Turn voice off** in the chat header.
- The work board pairs agents with their current tasks. **Up next** lists scheduled runs by name and local start time. At small sizes, the boards show counts and the next start time. Zoom in for up to two entries or select a board for the full list. The lab monitor opens **Workflow activity**.
- Select the pantry coffee machine to see who’s on break.
- Select a printer for the [run list](/runs). Open a run to inspect the steps, evidence and data. **Locate in workspace** takes you back to active work on the floor.

Signs move with the office. If you change the layout, **Directory** still provides access to all the displays. If the live feed is delayed, check the message inside a display and use **Retry** when available. See [troubleshooting](/docs/troubleshooting).

## Adjust the workspace appearance and navigation

In **Directory → All pages**, choose **Light** or **Dark** under **Appearance**. The choice applies to this browser. If another device looks different, check its own setting and system theme.

If a page is missing, check which modules are enabled on this installation. Some pages only appear when the backend reports that capability. For **Diagnostics**, check your [Profile](/profile) preferences as well.

## Switch the lights and check the weather

The office keeps a constant light level. In **Builder → Setup library → Campus**, set **Lamp defaults** to **Auto**, **On** or **Off**. Auto lights occupied desks during work and garden lamps at dusk. Tap a bulb to override its setting. **Directory → Browse → Reset indoor lamps to automatic** clears indoor overrides.

The garden follows your device clock. **Local weather** in the same builder section is off by default. If you enable it, opening the garden asks your browser for permission to use your location. The garden sends coordinates rounded to one decimal place to [Open-Meteo](https://open-meteo.com/) and refreshes conditions every 15 minutes while visible. Turning it off clears the location and reading. Only the preferences are saved for your account on this browser. If weather is unavailable, the garden uses the clock alone. Reduced motion keeps the weather still.

Use the green **EXIT** door in the Level 1 corridor to go outdoors. From upstairs, take the stairs down first. Tap a building to enter its first floor. Drag to move around and pinch or scroll to zoom. Tap a facility to see its status or a lantern to switch it.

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

Select an agent to follow their work. Drag the office to pan. On a touch screen, double-tap a room to zoom in or tap a board to bring its text into focus. Pinch inward to fit the whole floor. You can also zoom with the mouse wheel. With the camera focused, **Home** fits the floor and **Page Up** and **Page Down** change floors. You can also use the stairs.

Selecting other furniture or a room clears open panels. To inspect your selection, choose **Directory → Browse**. **Escape** closes the panel. Choose **Directory → Campus** to visit the grounds. **Edit layout** opens the [builder](/observatory/builder).

Desk screens show writing, checking, processing or waiting. A brief thinking cue marks a new step. Rack lights reflect the number of running workflows. Look for a new note on the approval board, a ringing phone when the Main Agent needs your attention, and a sheet at the printer when a run succeeds. Agents can meet at a shared table for a handoff.

Idle walks, breaks and chats are simulated. Select the coffee machine to see who is taking a break and what they chose. During this visit to the workspace, agents can return to favorite seats and meet familiar colleagues. Work takes priority. Breaks never launch workflows or change assigned desks. Reduced motion keeps the office still and the live boards available.

For floor layouts and events, see the module documentation in `modules/observatory/README.md` in the Open Agency frontend repository.

## Check first when it is not working

1. Confirm that you are signed in and that [Assistant](/assistant) answers a text message. See [first conversation](/docs/first-conversation).
2. Use **Retry** on the page. If every panel fails, check that the backend is running and reachable. See [installation](/docs/installation).
3. If the office reports delayed updates, reload the page and check the network connection.
4. Compare with [Runs](/runs) to see whether the data is missing or only the view is stale.
