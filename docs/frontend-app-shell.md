# Frontend App Shell

## Purpose

Select **Voice** or **Workspace** in the top navigation to switch homes. The label names the destination. A new browser starts in Voice. Explicit page links keep their destination. Workspace has the corner companion, and Voice opens permitted pages in windows. Voice uses one microphone and conversation. Choose **Voice options → Activity and teams** for workflow rosters and runs. Linked results can show named agents around the microphone. Select an agent to inspect their role. Only one unambiguous, permitted run can supply live activity. An animated handoff requires a recorded transfer with both participants identified.

Voice uses one output analyser. Only a playing assistant message with a matching conversation, message ID and explicit agent identity can activate a member’s speaking ring. Progress prompts, approvals and recorded handoffs cannot identify a speaker. Local voice commands open read-only activity, handoff, agent and reply details using the current conversation and available roster. Only the selected run supplies events. A client receipt never replaces the reply in the result window.

**Continue in Chat** attaches an event or task to the next typed message. The shell rebuilds a local link from the record IDs. Voice minimizes its open pages without discarding them. Removing the reference keeps the draft. The reference is held in the signed-in shell and clears on successful submission or account change.

### Upgrade and recovery

The browser reads `agency:user-preferences:v2`. Existing Basic and Intermediate users enter Voice and Advanced users enter Workspace on migration. The previous v1 entry remains available to the older shell. Preserve it and the account-specific voice settings when rolling back. Restore the previous compatible frontend build for this edition, then check a bookmarked page, the desktop companion and Voice with a test account. Keep the current desk storage and asset catalog.

The protected frontend now behaves like an authenticated application shell rather than a set of disconnected pages.

## Public Routes

Routes accessible without authentication:

- `/login`
- `/setup` for first-run onboarding
- `/docs` and its child pages for the public handbook

Notes:

- The root route checks setup status and redirects to onboarding, Assistant or Workspace.

## Protected Routes

Routes behind the authenticated dev session:

- `/workflows`
- `/assistant`
- `/profile`
- workflow details, runs, models, agents, integrations and other pages under `app/(protected)`

Protection mechanism:

- `proxy.ts` checks the NextAuth session via `/api/auth/session`
- unauthenticated users are redirected to `/login`

## How the assistant reads a page

The floating assistant samples the page when you send a message or finish speaking.
In Voice, it uses the focused same-origin window. A retry keeps the original
snapshot. Headings, selected tabs, status messages and button labels come from
the current interface. An open dialog takes priority over the page behind it.

When building a page, use semantic elements in `#main-content`. Mark sensitive
regions with `data-assistant-private` and assistant overlays with
`data-assistant-ui`. Keep sensitive values out of labels and page metadata.
For canvases or other non-text views, call `useRegisterAssistantPageContext`
with a small `summary` derived from the data being displayed. Include feed
health and the current selection where useful. See
[`officeContext`](../modules/observatory/live/officeContext.ts) for an example.
Test how the summary changes when the data updates without a route change.

Page content is descriptive. It cannot authorize a tool or approve an action.
Live voice and the review card share `useApprovalDecision`. A spoken reply is
eligible only after the matching request has finished playing. The server
classifies the reply against the pending request and the client rechecks the
active session before submitting a decision.

## Page windows in Voice

The Assistant page opens directly in Voice. Use **Voice options → Open a page**
or say “Open Observatory” after waking your agent.
“Show me Workflows” opens a second window. Try “Tile windows”, “Move
Observatory to the left”, “Make it bigger”, “Minimize Workflows”,
“Restore Workflows”, “Close this window” or “Close all windows”.
The message input in Voice also accepts these commands.

Drag a title bar to move a window or its lower-right corner to resize it.
With a title bar focused, use arrow keys to move and Shift + arrows to resize.
Select an open page in the dock to focus or minimize it. On narrow screens,
switch between pages in the dock. Select the dimmed background to return
to Voice with the pages minimized. Save edits before closing a window or
leaving Voice. Observatory shows the live view. In Workspace, use **Customize Observatory**
to change the layout when you have permission.

The parent keeps the only live microphone session. Page windows load local
routes with the usual authentication and feature permissions. A fresh user
command can control windows. Assistant replies and historical messages cannot.

## Workspace chat

Open the floating assistant to chat without leaving the current page. If it
is hidden, open workspace search and choose **Ask the Main Agent**.
Use **Conversation history** to resume a thread or start
a new one. The **Workspace / Voice** switch is available in both headers.
Opening chat does not start microphone capture. If you were already talking
in Voice, the same conversation and microphone session can continue here.

## Layout Structure

Protected pages are wrapped by:

- `app/(protected)/layout.tsx`
- `components/app-shell/AppShell.tsx`

Shell structure:

- desktop sidebar
- mobile drawer navigation
- sticky top header
- current user context in the shell
- logout entry through the user menu
- cached backend health indicator in the shell header/sidebar

## Navigation Mapping

The shell navigation uses existing frontend pages but labels them to better align with the backend's app-centric domains.

### Workspace

- `Workflows` -> `/workflows`
  - canonical workflow management landing page

- `Chat` opens the main-agent chat panel on the current Workspace page.
- The header switch opens Voice at `/assistant`. The sidebar and mobile drawer omit this shortcut.
- `System → Module Manager` opens `/module-manager`. The server forwards the signed-in local session to the backend for module operations. The backend checks administrator status and scope for every request.
- **Help → Documentation** opens the handbook at `/docs` inside Workspace. Use **Browse guides** or **Ctrl+/** to find an article. **Ctrl+K** still searches the workspace. Signed-out readers get the standalone handbook with **Ctrl+K** for guide search.

### Account

- `Profile` -> `/profile`

## Backend Health Behavior

Backend health is surfaced through:

- `components/app-shell/BackendHealthIndicator.tsx`

Behavior:

- calls the backend health endpoint through `healthApi.getHealth()`
- shows `checking`, `online`, or `offline`
- uses React Query caching
- does not refetch aggressively
- supports manual refresh

Current query behavior:

- `staleTime`: 60 seconds
- `gcTime`: 5 minutes
- `refetchOnWindowFocus`: disabled
- `retry`: 1

## Current User And Logout

The shell displays:

- current user name
- current user email
- avatar/menu

Logout behavior:

- handled through NextAuth `signOut`
- redirects back to `/login`

## Migration Note

The shell now presents the app as an authenticated workspace aligned to backend domains. `/studio`, protected `/crew/*` product routes, and frontend-local `/api/crew/*` routes have been removed. Workflow runtime calls now use canonical backend workflow/execution routes, and frontend CRUD ownership lives under `/workflows/*`.
