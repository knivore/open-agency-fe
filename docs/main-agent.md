# Main Agent

During [setup](http://localhost:3000/setup), the user chooses a display name in **Agent name**. The form starts with
`Main Agent` and sends the chosen name as `agent_name` to `POST /setup/main-agent`. Use the saved name for the chat
label and the agent ID for lookups. “Main Agent” in this guide refers to the role.

This document covers the frontend side of the Agency main agent. The backend-native behavior is documented in
`../open-agency/docs/main-agent.md`; this file focuses on the `open-agency-fe` setup: UI surfaces, component wiring, page-context
metadata, stream handling, and how proposals/approvals are rendered.

This doc should not define backend runtime behavior, model setup, tool policy, prompt rules, or approval enforcement.
Those belong in the backend `agency` repo. The frontend only supplies context and renders backend state; it does not own
the main-agent decision loop.

For frontend code changes made by Codex or coding agents, follow the repository `AGENTS.md`: add concise inline
comments, docstrings, or function-level notes where implementation reasoning is not obvious, especially around adapter
boundaries, guardrails, async flows, caching, retries, and workarounds.

## Main Workflow

Open **Workflows** and look for **Main Agent · Protected**. Its graph opens in **Capabilities**.
Select a node or use the selector on a smaller screen. **Main Agent** shows the configured model,
context window, handoffs and guardrails. **Voice and chat** explains how follow-ups and summaries work.

- **Tools and approvals** searches visible operations by name, ID or description. Filter for read-only
  tools or required approvals. Per-request restrictions still apply.
- **Skills** lists built-in guidance, the pinned local library and approved personal procedures.
  Filter by origin. Each local file is verified when loaded.
- **Code Mode** shows whether sandboxed composition is available and which record reads qualify.
  This inventory describes what can be used. Open **Run** to inspect recorded execution evidence.
- **Workflow monitoring** shows eligible workflows, supervision and the latest check.
  **Agent health** covers workflow steps and agents working independently. Idle means no recent
  activity is visible. Desk, camera and embedding status resets on a service restart.
- **Self-review** shows the Main Agent's own signals. Admins can change health reporting for the
  Main Agent and other agents separately. Full supervision of the Main Workflow is a separate setting.
- **Daily learning** shows the schedule, review progress and how to review suggestions.
  A user correction can flag an answer that was wrong even when a tool succeeded.

**How the Main Agent works** summarizes coverage above the graph. The graph refreshes agent data
every 30 seconds while visible. Capability nodes stay separate from the executable steps in
**Design**, **Run** and **Live**. Editing the workflow opens the executable graph.

Assigned workflows keep their edit, export and run controls. The list and detail views hide
Delete when the server reports a protected assignment. Renaming a workflow leaves that
assignment intact. Editing the graph does not reschedule the background services.

For an ongoing task, continue in the same chat by voice or text. The context meter shows
when a summary represents older messages. The original transcript stays in chat history.
Start another chat when you want a separate conversation. A new chat can still use authorized
saved memories.

## Surfaces

The frontend exposes the main agent in two ways:

- `/assistant`: the full conversation workspace with history, files, compact packs, activity, proposals, and approvals.
- floating popup assistant: the same `ConversationWorkspace` in popup mode, opened from protected app pages such as
  workflows, agents, tools, runs, and integrations.

Both surfaces use the canonical backend conversation APIs:

- `POST /conversations`
- `GET /conversations`
- `GET /conversations/main-agent-profile`
- `GET /conversations/{conversation_id}/messages`
- `POST /conversations/{conversation_id}/messages`
- `GET /conversations/{conversation_id}/stream`
- `GET /conversations/{conversation_id}/approval-requests`
- approval approve/reject routes under `/conversations/approval-requests/*`

Browser chat should use `response_mode: "async"` so long LLM planning and tool calls continue through the conversation
stream instead of blocking the UI.

Frontend ownership:

- render the full assistant and popup assistant experiences
- collect compact page context from app workspaces
- submit user messages and metadata to backend conversation APIs
- subscribe to conversation SSE streams and backfill missed messages
- render assistant activity, proposal cards, approval cards, model-auth recovery actions, and generated files

Backend ownership:

- resolve the active `MainAgentProfile`, model profile, and tool set
- run the main-agent LLM and system prompt
- validate tool calls against policy
- create, persist, approve/reject, and apply approval-gated mutations
- enforce workflow/tool visibility, trust, and side-effect policy

## LLM-First Behavior

Plain user text is sent to the backend main-agent LLM. The frontend should not parse natural language into deterministic
workflow, agent, tool, or run mutations. The backend model chooses a tool from the policy-visible tool set, then backend
policy validates the call and creates approval requests where required.

Structured app payloads may still be sent when the UI is already performing an explicit app command, such as an existing
workflow proposal or execution request. Natural-language assistant messages should stay LLM-first.

## Goal Mentions

Goals are durable objectives, not personas. `@persona` changes the assistant persona or behavioral lens; `@goal`
selects, creates, inspects, or steers a long-running objective that can outlive the current conversation and individual
workflow runs.

Expected chat patterns:

```text
@goal Create a long-running goal to monitor competitor pricing weekly.
@goal:pricing-monitor What is the current status?
@goal:pricing-monitor Add a success criterion requiring evidence links.
@goal:pricing-monitor pause
```

Current frontend support:

- the assistant composer has a compact `@` context menu for goal and persona actions
- the goal tab is backed by `goalsApi.getOperatorView()`
- the goal tab requests only active goals; completed, failed, cancelled, and abandoned goals are omitted after refresh
- the composer picker shows at most 20 matching active goals and exposes filtering when the active list is larger
- the goal tab manages existing goals with edit, pause, resume, and stop controls
- new goals are initiated from typed `@goal ...` chat intent rather than from the picker
- selecting a goal inserts `@goal:<goal-id>` into the composer
- typed `@goal` and `@persona` tokens are highlighted in the composer to show that special mention routing is active
- selected goal context is shown as a compact composer chip until cleared
- selecting a persona inserts an inline `@persona` mention without creating durable goal context
- messages sent with a selected goal include `goal_id`, `goal_mentions`, and `goal_intent` metadata
- goal completion, evidence review, and high-risk completion approval belong in goal detail or operator surfaces, not the
  quick composer picker
- high-risk goal actions still rely on backend approval flows

The assistant context menu and typed goal client live in `components/conversations/AssistantContextMenu.tsx`,
`types/goals.ts`, and `lib/api/backend/goals.ts`. Workflow execution forms still use
`components/goals/GoalSelector.tsx` when a goal needs to be attached to a workflow run.

## Popup Page Context

Protected pages can make the floating assistant page-aware by passing a `contextMetadata` callback into
`ConversationWorkspace`. The callback should return:

- `page_context`: current surface, route, title, selected IDs, visible entities, summaries, and allowed actions.
- `assistant_providers`: page-scoped provider capabilities that the backend LLM may choose from.

Use `assistantProviderMetadata(pageContext)` from `lib/assistant/providerManifest.ts` and merge it with the page context
snapshot before sending messages.

Keep context compact and stable:

- use selected ID keys such as `workflowId`, `agentId`, `toolId`, and `runId`
- include small `entities` entries with `type`, `id`, and a human label or name
- include the current `surface`, `route`, and user-facing `title`
- expose only providers that are relevant to the current surface

The backend prompt treats page `selection` and `entities` as the target for words like "this", "current", and
"selected". Provider metadata is only a hint for the model; it is not a deterministic router.

Frontend pages should treat `assistant_providers` as a capability advertisement. They should not choose the backend tool
for the LLM or mark a mutation as already approved.

## User Experience

Popup mode shows the active page target in the header, for example `Context: Agent: Research Agent`, plus provider chips
when the page supplied provider metadata.

Approval cards show a source chip when the approval originated from popup context. Backend approval metadata can include
`source_page_context`, `source_surface`, `source_route`, and `source_provider_ids`, allowing the frontend to show which
page/provider produced the proposal.

Live activity items translate common provider tool calls into readable labels such as:

- `Preparing workflow proposal`
- `Preparing agent proposal`
- `Preparing tool proposal`
- `Reading run state`
- `Controlling run`
- `Reading connector credentials`

## Mutation And Approval Boundaries

Workflow, agent, and tool changes should remain proposal/approval based. The assistant may prepare a proposal, but the
backend should persist the change only after the user approves the request.

Direct execution control is appropriate only when the user explicitly asks for a control action such as pausing,
resuming, or cancelling the selected run. Protected workflow launches and approval-gated tools still use backend
approval policy.

## Shared assistant acceptance

Use the paired backend’s `docs/ollama-voice-assistant-uat.md` under **Implementation order
across both products** for the goal, phase status and owner sign-off. Record the frontend
and backend revisions together. For every shared change in `Open-Agency-FE`, check the
same user-visible result in `Agency-FE` with its own backend. Keep each product’s identity,
handbook routes, office features and asset inventory intact.

- Start from Basic, Intermediate and Advanced. Check standby, the active microphone
  and the selected conversation across navigation, reconnect and Stop.
- Ask about the visible page and then change selection. Compare the spoken opening,
  final answer and replay with the snapshot taken for each request. A recognition
  preview must never submit a turn or decide a review.
- Exercise the signed-in spoken review and the card for the same request. Verify one
  decision, no repeat execution and no authority from a voice-only pairing. Test a
  stale response and a proposal requiring a visual review.
- Check that desk chat stays scoped to its user, a task links to one run and a rerun
  uses the saved workflow. Check the office roster and page context on a narrow screen.
- Compare a day of live office activity with the replay and building-use report.
- For the Phase 2 Code Mode trial, use a test owner and the matching backend
  with its program worker installed. Ask a question about several runs using
  only the workflow name. In a fresh chat, repeat with the verified workflow
  ID. Test an explicit request to use a program separately. An ordinary
  call can also give a correct answer. Record the method from the receipts.
- Change one condition by voice. Compare the first answer and the correction
  with the source records. Check the exact ID on screen and by ear, and
  measure time to first audible speech. A spoken answer should explain the
  result and any missing evidence without reading code or logs aloud.
- Repeat with one missing source, then with Stop and reconnect. Ask for a
  preview of a change and decline it. Verify that the temporary helper
  leaves the catalog unchanged and that neither preview nor replay performs
  the action. Record each product's result in its backend acceptance checklist.
- Pin an activity, follow its input to a recorded task and open the original event.
  Switch views and return to the same run. Verify the run ID and execution count
  stay fixed during replay. Only an intentional rerun should add an execution.
  Compare the failure and trigger with the agent's answer about the run.
- Ask whether a second launch was a retry. Try a real retry and two separate
  schedules. Repeat with a test account that can see only the original run.
  Check the detail view, spoken answer and transcript for private run details.
  If the records are insufficient, the assistant should say what it cannot verify.
- Reopen a partial answer in the transcript and in each voice mode. The conversation
  workspace tests check the “Reply incomplete” warning when the backend returns
  `output_truncated`. A normal answer keeps its original wording.
- **Still open** — use a real output limit in a signed-in session. Verify the warning
  on playback and replay. Compare the workflow failure and receipts with the transcript.
  Confirm that continuing the conversation never repeats the original action.

For a focused local check, run the following from this frontend checkout.

```sh
npm test -- components/conversations/ConversationWorkspace.test.tsx lib/assistant/visiblePage.test.ts modules/observatory/live/officeContext.test.ts lib/api/backend/conversations.test.ts components/conversations/liveVoiceCapture.test.ts components/runs/components/RunDetailWorkspace.test.tsx content/docs/catalog.test.ts
```

For changes to tracing or recorded playback, also run the graph and replay tests.

```sh
npm test -- components/agency-graph/ActivityMap.test.tsx components/runs/components/RunDetailWorkspace.test.tsx components/workflow/graph/RecordedRun.test.tsx components/workflow/graph/flowTrace.test.ts lib/agency-graph/activity.test.ts lib/executionLinks.test.ts modules/react-flow-graph/useReplayCursor.test.ts modules/sigma-graph/ForceGraph3DCanvas.lifecycle.test.tsx
```

For the [signed-in window test](../e2e/voice-windows.spec.ts), start this client
and its paired test backend. Set `E2E_FRONTEND_URL`, `E2E_BACKEND_URL`,
`E2E_DEV_AUTH_EMAIL` and `E2E_DEV_AUTH_PASSWORD` for a disposable account that
can open Observatory and see at least one workflow. The workflow list shows
its search field only when it has entries.

```sh
npm run test:e2e -- e2e/voice-windows.spec.ts --workers=1 --timeout=110000
```

Run once on a fresh server. Then open Assistant, `/observatory/embed` and
`/workflows` while signed in, confirm that workflow search is visible and
repeat in a fresh browser session. Record each result separately. A warm
pass leaves any cold failure open. This test uses clicks and a narrow
viewport. Spoken navigation and physical device playback need their own
evidence in the paired backend’s acceptance checklist.

## Related Backend Doc

See `../open-agency/docs/main-agent.md` for the backend model profile, system prompt, tool planning, policy gates, approval
metadata, and model-auth behavior.
