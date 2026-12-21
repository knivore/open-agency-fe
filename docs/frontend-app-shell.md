# Frontend App Shell

## Purpose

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
leaving Voice. Observatory shows the live view. Use **Customize Observatory**
in Advanced mode to change the layout.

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
