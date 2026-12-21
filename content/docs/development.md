## Prepare the sibling checkouts

Keep the product repositories side by side. The backend launcher looks for `../open-agency-fe` by default. Override `AGENCY_FE_DIR` if your frontend lives elsewhere.

```text
projects/
  open-agency/       Backend, runtime, launchers and tests
  open-agency-fe/    Next.js application and documentation
  agency-modules/    Optional adapters and services
```

Follow [Installation](/docs/installation) for prerequisites. From an existing backend checkout run `./agency start --local` on macOS or Linux, or `.\run-windows.cmd start --local` on Windows. Check the backend at `http://localhost:8000/health` and the frontend at `http://localhost:3000/docs`. These are the default local ports.

For frontend-only changes, start one Next.js development server. If the launcher already started it, use that instance. Otherwise, from a fresh frontend checkout with its local configuration prepared, run the following commands.

```sh
npm ci
npm run dev
```

The development script prepares voice assets before Next.js starts. Keep local environment files and credentials out of version control. A variable with the `NEXT_PUBLIC_` prefix can reach the browser.

## Find the right layer

- **Page and navigation.** In `open-agency-fe`, start at the route under `app/`. Protected pages live under `app/(protected)/`. Check `proxy.ts` when a new page redirects before rendering.
- **Feature behavior.** Follow the route to its workspace or module. Smart Home code belongs under `modules/smart-home`. Keep shared inputs and dialogs reusable. The feature owns mutations and permission decisions.
- **Transport.** Check `lib/api` and the relevant `app/api` handler. A browser may call a same-origin frontend handler that adapts a session before contacting the backend. Confirm the actual URL before debugging an [API response](/docs/api).
- **Backend behavior.** Start at `app/api/routes` in `open-agency`. Follow the call into `app/services`, domain types in `app/domain`, then the relevant runtime or tool implementation. Persisted schema changes also need a migration and an upgrade test.
- **Optional capabilities.** Keep vendor-specific code and dependencies in the pack. See [Module authoring](/docs/authoring) before adding a dependency to the core image.

## Make a small change and verify it

Consider a fix to a protected page that loses its destination after login. Add a case to `proxy.test.ts` that checks the callback path including its query string. Cover an authenticated visit, an anonymous visit and a public route. Run these checks in the frontend checkout.

```sh
npm run test -- proxy.test.ts
npm run typecheck
npm run lint
```

For a user-facing change, repeat the interaction in a browser at desktop and mobile widths. Run `npm run build` in a separate checkout or after stopping the development server. Both commands use the Next.js build directory.

For a backend change, use Python 3.12 or later in an isolated environment with the repository requirements installed. Set test mode only in the test shell. For example, from the backend checkout with the environment activated, run this in a POSIX shell.

```sh
APP_ENV=test AGENCY_INTERNAL_API_KEY= python -m unittest tests.test_api_main
```

Add a regression test that fails before your change. For a permission change, include a denied request as well as a successful one. Use disposable records and simulated services for tests that would otherwise contact real accounts.

## Keep the handbook in sync

The public pages live in `open-agency-fe/content/docs`. Edit the Markdown for an existing slug or register a new slug, title and description in `catalog.ts` alongside its Markdown file. Start the body with a second-level heading. The page supplies the title.

Verify the direct URL while signed out, follow its related links and check that protected destinations still require login. Include changed defaults, migration steps, checks performed and untested environments in the review. See the [backend testing guide](https://github.com/knivore/open-agency/blob/main/docs/testing.md) for broader suites.
