# Test tiers

Run from the repository root after `npm ci`.

| When | Command | Coverage |
| --- | --- | --- |
| Editing | `npm run test:dev` | Nearest Vitest tests for each change |
| Before committing | `npm run test:commit` | Transitive consumers plus authentication and approval checks |
| Before merging | `npm run test:full` | All Vitest tests, equivalent to `npm test` |
| Overnight | `npm run test:nightly` | Standalone Playwright journeys on an isolated Next server |
| Maintenance | `npm run test:audit` | Reports similar test bodies without mutating test files |

## Preview a selection

```sh
npm run test:dev -- --list
npm run test:commit -- --base origin/main --list
```

The local diff includes staged, unstaged and untracked non-ignored files. A base adds changes since the merge base. Local tests execute working-tree contents. A clean development diff is a no-op. Commit checks still exercise critical paths.

The selector reads TypeScript imports using the project's compiler options, including relative paths, re-exports and the root alias. Development stops at the nearest tested layer for each input. Commit checks traverse the whole graph. If any input is shared configuration, removed, outside the mapped source tree or unmapped, the selector runs full regression. An unavailable base also triggers full regression. Static imports cannot guarantee coverage of runtime lookups or convention-based wiring. CI runs full regression and type checking on pull requests, merge groups and main pushes. Check the results before merging.

The local pre-commit hook is optional. In a clone without a hook manager, enable it with `git config --local core.hooksPath .githooks`. Otherwise add `npm run test:commit` to your existing hook. No installer changes Git settings.

## Browser and maintenance jobs

The default nightly job runs at 18:43 UTC. Install Chromium with `npx playwright install chromium`, or set `E2E_BROWSER_CHANNEL=chrome` for an installed Chrome. Standalone tests start their own Next dev server on loopback port 3267 and refuse to reuse a running server. They cover signed-out keyboard navigation, old help links and mobile setup guidance. Run them in an isolated checkout. The Monday UTC job and manual runs also list possible duplicate cases. Check fixtures, permissions and distinct outcomes before merging any tests.

Authenticated tests can write data. Use a disposable test deployment only. Set both `E2E_FRONTEND_URL` and `E2E_BACKEND_URL` plus the corresponding E2E test credentials, then run `npm run test:nightly -- --live`. The original `npm run test:e2e` entry point remains available. Some suites have their own environment requirements.

To opt in to scheduled authenticated tests, provide a dedicated self-hosted runner labelled `agency-test`, the repository variables `TEST_FRONTEND_URL`, `TEST_BACKEND_URL`, `TEST_USER_EMAIL` and `TEST_USER_ID`, and the secret `TEST_USER_PASSWORD`. Use a test deployment matching the revision being exercised. The workflow does not deploy applications.
