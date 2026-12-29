import { expect, test, type Page, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { ObservatoryAssetDefinition } from '../modules/observatory/engine/assets/assetRegistry';
import { organize, type Assignment } from '../modules/observatory/live/organization';
import { workstations } from '../modules/observatory/live/stations';

const layout = JSON.parse(readFileSync('modules/observatory/layouts/publishedLayout.json', 'utf8'));

test.use({ viewport: { width: 1440, height: 960 } });
test.setTimeout(90000);

async function open(
  page: Page,
  path: string,
  published = layout,
  people = [{ id: '000-office-e2e', name: 'Office tester', role: 'Assistant' }]
) {
  if (path === '/observatory' || path.startsWith('/workspace')) {
    await page.addInitScript(() => {
      localStorage.setItem('agency:user-preferences:v1', JSON.stringify({ interfaceMode: 'advanced' }));
    });
  }
  // Exercise the real canvas against known furniture without publishing a test layout.
  await page.route('**/api/observatory/published-layout', (route) =>
    route.fulfill({ json: { layout: published } })
  );
  await page.route('**/agents', (route) =>
    route.fulfill({
      json: { items: people },
    })
  );
  // Keep synthetic rosters out of the signed-in account's permanent plan.
  if (!path.includes('/builder')) {
    const inventory = JSON.parse(
      readFileSync(
        'modules/observatory/assets/furnitures/furniture-manifest.generated.json',
        'utf8'
      )
    );
    const assets = new Map<string, ObservatoryAssetDefinition>(
      inventory.assets.map((a: ObservatoryAssetDefinition) => [a.id, a])
    );
    const stations = workstations(published, assets);
    let saved: Assignment[] = [];
    let revision = 0;
    await page.route('**/api/observatory/seating?*', (route) => {
      const { residents, change } = route.request().postDataJSON();
      saved = organize(residents, stations, saved, change);
      return route.fulfill({
        json: { revision: String(++revision), stations, assignments: saved },
      });
    });
  }
  page.setDefaultTimeout(12000);
  await page.goto('/login?callbackUrl=' + encodeURIComponent(path), {
    waitUntil: 'networkidle',
    timeout: 45000,
  });
  if (new URL(page.url()).pathname === '/login') {
    await page
      .getByLabel('Email')
      .fill(process.env.E2E_DEV_AUTH_EMAIL ?? process.env.DEV_AUTH_EMAIL ?? 'dev@example.com');
    await page
      .getByLabel('Password')
      .fill(process.env.E2E_DEV_AUTH_PASSWORD ?? process.env.DEV_AUTH_PASSWORD ?? 'change-me');
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  const destination = path === '/observatory' ? '/workspace' : path;
  await expect(page).toHaveURL((url) => url.pathname === destination, { timeout: 30000 });
  await expect(page.getByLabel('Observatory Phaser canvas').locator('canvas')).toBeVisible({
    timeout: 30000,
  });
  // The office deep link now lands on the workspace. Open its interactive
  // directory for scenarios that previously started in the full Observatory.
  if (path === '/observatory') {
    await button(page, 'Office directory').click();
    await button(page, 'Browse').click();
  }
}

async function capture(page: Page, name: string) {
  if (process.env.OFFICE_SCREENSHOTS)
    await page.screenshot({ path: process.env.OFFICE_SCREENSHOTS + '/' + name + '.png' });
}

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });

// Fit centers the 27 by 22 tile floor, including when the frame is letterboxed.
async function tile(canvas: Locator, x: number, y: number) {
  const box = await canvas.boundingBox();
  if (!box) throw Error('Missing canvas');
  const { width, height } = layout.world.maps[0].size;
  // The builder reserves 64 world pixels under the grid for the debug readout.
  const drawHeight =
    height +
    ((await canvas.evaluate((node) => node.tagName === 'CANVAS'))
      ? 64 / layout.world.grid.tileSize
      : 0);
  const scale = Math.min(box.width / width, box.height / drawHeight);
  return {
    x: box.width / 2 + (x - width / 2) * scale,
    y: box.height / 2 + (y - drawHeight / 2) * scale,
  };
}

test('pins a workstation across floors and finds the agent by department after reload', async ({
  page,
}) => {
  await open(page, '/observatory');
  const details = page.getByRole('region', { name: 'Selection details' });
  await page.getByRole('button', { name: /Office tester Level 1/ }).click();
  await button(details, 'Edit seating').click();
  await details.getByLabel('Department', { exact: true }).selectOption({ label: 'Operations' });
  const target = 'Level 2 · Small Meeting B · Station 1';
  await details.getByLabel('Home workstation', { exact: true }).selectOption({ label: target });
  await button(details, 'Save seating').click();
  await expect(details).toContainText('Pinned · ' + target);
  await page.reload();
  await button(page, 'Office directory').click({ timeout: 30000 });
  await button(page, 'Browse').click();
  await page.getByLabel('Search agents').fill('Operations');
  await page
    .getByRole('button', { name: /Office tester Level 2 · Home in Small Meeting B/ })
    .click();
  await expect(details).toContainText('Pinned · ' + target);
  await expect(details).toContainText('Operations');
});

test('splits and rejoins buildings in a draft, then opens the outdoor campus without publishing', async ({
  page,
}) => {
  test.setTimeout(150000);
  await open(page, '/observatory/builder');
  await button(page, 'Setup library').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Campus').click({ timeout: 6500 });
  await dialog.getByLabel('Building for Level 2').fill('Studio');
  await expect(dialog.getByRole('region', { name: 'Campus preview' })).toContainText('2 buildings');
  await capture(page, 'campus-builder');
  await button(dialog, 'Apply campus to draft').click();
  const read = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('observatory:layout:draft:v1') ?? '{}'));
  await expect.poll(async () => (await read())?.world?.maps?.[1].building).toBe('Studio');
  const campus = await read();
  expect(campus.world.maps[1].objects).toEqual(layout.world.maps[1].objects);
  await button(page, 'Undo').click();
  await expect.poll(async () => (await read())?.world?.maps?.[1].building).toBeUndefined();
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({ json: { active_profile: null, pending_approvals: [] } })
  );
  await page.route('**/executions/active', (route) => route.fulfill({ json: { items: [] } }));
  await open(page, '/observatory', campus);
  const sites = page.getByRole('region', { name: 'Campus grounds' });
  await expect(sites).toBeVisible({ timeout: 35000 });
  await sites.scrollIntoViewIfNeeded();
  await capture(page, 'campus');
  await button(sites, 'Enter Studio').click();
  await expect(button(page, 'Level 2')).toHaveAttribute('aria-pressed', 'true');
  await button(sites, 'Enter Main').click();
  await expect(button(page, 'Level 1')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Office tester Level 1/ }).click();
  await button(page, 'Visit Level 2').click();
  // Following a traveller replaces the directory with the outdoor camera
  // until the same person reaches the destination building.
  const outside = page.getByRole('region', { name: 'Outdoor view' });
  await expect(outside).toContainText('1 outside', { timeout: 35000 });
  await expect(
    outside.getByLabel('Outdoor grid').locator('title').filter({ hasText: 'Office tester' })
  ).toHaveCount(1);
  await capture(page, 'crossing');
  await expect(sites).toContainText('0 outside', { timeout: 12000 });
  await expect(button(page, 'Level 2')).toHaveAttribute('aria-pressed', 'true', { timeout: 9000 });
  const details = page.getByRole('region', { name: 'Selection details' });
  await expect(details.getByRole('heading').first()).toHaveText('Office tester');
  await expect(button(details, 'Pause follow')).toBeVisible();
});
test('saves simulated weather and lighting without blocking the camera', async ({ page }) => {
  let data = { lighting: 'day', ambient: false, bookmarks: [] };
  await page.route('**/api/observatory/views?*', (route) => {
    if (route.request().method() === 'PUT') data = route.request().postDataJSON();
    return route.fulfill({ json: data });
  });
  await open(page, '/observatory');
  const settings = page.getByText(/^My views/);
  await settings.click();
  await page.getByLabel('Lighting', { exact: true }).selectOption('dusk', { timeout: 5000 });
  const weather = page.getByLabel('Weather', { exact: true });
  await page.getByLabel('Garden routine').selectOption('social');
  await weather.selectOption('rain');
  const sky = page.locator('[data-weather="rain"][data-period="dusk"]');
  await expect(sky).toHaveCount(1);
  const camera = page.getByLabel('Office camera', { exact: true });
  await camera.press('=');
  await expect(camera).not.toHaveAttribute('data-camera-zoom', '1.000');
  await camera.press('Home');
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await camera.scrollIntoViewIfNeeded();
  await capture(page, 'dusk');
  await page.reload();
  await button(page, 'Office directory').click({ timeout: 30000 });
  await button(page, 'Browse').click();
  await expect(sky).toHaveCount(1, { timeout: 35000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settings.click();
  await expect(page.getByLabel('Garden routine')).toHaveValue('social');
  await weather.selectOption('snow');
  await expect(page.locator('[data-weather="snow"]')).toHaveCount(1);
  await expect
    .poll(() =>
      page
        .locator('[data-weather="snow"]')
        .evaluate((el) => el.getAnimations({ subtree: true }).length)
    )
    .toBe(0);
});
test('locates a project room from live workflow runs and releases it when they finish', async ({
  page,
}) => {
  let active = true;
  const draft = structuredClone(layout);
  const meeting = draft.world.maps[1].rooms.find(
    (r: { name: string }) => r.name === 'Medium Meeting Room'
  );
  meeting.runtime = { workflowId: 'release' };
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({ json: { active_profile: null } })
  );
  await page.route('**/executions/active', (route) =>
    route.fulfill({
      json: {
        items: active
          ? ['a', 'b'].map((id) => ({ id, workflow_id: 'release', status: 'running' }))
          : [],
      },
    })
  );
  await page.route('**/executions/*/events**', (route) => route.fulfill({ json: { items: [] } }));
  await open(page, '/observatory', draft);
  const projects = page.getByRole('region', { name: 'Project rooms' });
  await expect(projects).toContainText('2 runs', { timeout: 25000 });
  await projects.getByRole('button', { name: /Medium Meeting Room/ }).click();
  await expect(button(page, 'Level 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Selection details' })).toContainText(
    'Medium Meeting Room'
  );
  active = false;
  await expect(projects).toHaveCount(0, { timeout: 20000 });
});
test('reviews room totals in the builder and discards them without publishing', async ({
  page,
}) => {
  test.setTimeout(140000);
  await open(page, '/observatory');
  await page.getByLabel('Map layer', { exact: true }).selectOption('rooms');
  const report = page.getByRole('region', { name: 'Local floor activity' });
  await page.route('**/api/observatory/seating?*', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { revision: 'review', assignments: [] } })
      : route.fallback()
  );
  const draft = () => page.evaluate(() => localStorage.getItem('observatory:layout:draft:v1'));
  // Opening a builder with empty storage initializes a draft. Start from a saved
  // office so the assertion also catches a preview overwriting an existing design.
  await page.evaluate(
    (value) => localStorage.setItem('observatory:layout:draft:v1', JSON.stringify(value)),
    layout
  );
  const before = JSON.parse((await draft())!);
  await expect(button(report, 'Review in builder')).toBeEnabled({ timeout: 55000 });
  await button(report, 'Review in builder').click();
  await expect(page).toHaveURL(/observatory\/builder/, { timeout: 25000 });
  const dialog = page.getByRole('dialog');
  const review = dialog.getByRole('region', { name: 'Room activity review' });
  await expect(review).toBeVisible({ timeout: 25000 });
  await expect(
    dialog.getByText(/No safe consolidation|Apply optimization to draft/).first()
  ).toBeVisible({ timeout: 18000 });
  await capture(page, 'activity-review');
  await button(review, 'Discard observations').click();
  await expect(review).toHaveCount(0);
  expect(JSON.parse((await draft())!).world).toEqual(before.world);
});
test('measures visible room use and clears local traffic without changing camera controls', async ({
  page,
}) => {
  await open(page, '/observatory');
  const map = page.getByRole('group', { name: 'Floor mini-map' });
  const layer = page.getByLabel('Map layer', { exact: true });
  await expect(button(map, 'Follow Office tester')).toBeVisible({ timeout: 20000 });
  await expect(layer).toHaveValue('off');
  await layer.selectOption('rooms');
  const report = page.getByRole('region', { name: 'Local floor activity' });
  await expect(report).toContainText(/[1-9]\d* person-sec/);
  await button(map, 'View Pantry').press('Enter');
  await expect(
    page.getByRole('region', { name: 'Selection details' }).getByRole('heading')
  ).toHaveText('Pantry');
  await report.scrollIntoViewIfNeeded();
  await expect(report).toContainText(/Peak occupancy.*1 agent/);
  await expect(report).toContainText('Most time in handoffs · None observed');
  await capture(page, 'room-activity');
  await layer.selectOption('traffic');
  await expect(report).toContainText('tile entries');
  await expect(report).toContainText('Longest shared tile time · None observed');
  await page.setViewportSize({ width: 390, height: 844 });
  await report.scrollIntoViewIfNeeded();
  expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await capture(page, 'traffic-mobile');
  await page.setViewportSize({ width: 1440, height: 960 });
  await button(page, 'Level 2').click();
  await expect(layer).toHaveValue('traffic');
  await button(page, 'Level 1').click();
  await layer.selectOption('rooms');
  await expect(report).toContainText(/[1-9]\d* person-sec/);
  await button(report, 'Clear activity').click();
  await expect(report).toContainText('0 person-sec');
  await layer.selectOption('off');
  await expect(report).toHaveCount(0);
  await page.reload();
  // The restored room can crop out reception. Home brings the directory
  // sign back into view without changing the map layer.
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect(camera).toHaveAttribute('aria-busy', 'false', { timeout: 30000 });
  await camera.press('Home');
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await button(page, 'Office directory').click();
  await button(page, 'Browse').click();
  await expect(layer).toHaveValue('off', { timeout: 35000 });
});
test('keeps the agent inspector in sync as work pauses for review', async ({ page }) => {
  const issues: string[] = [];
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') issues.push(message.text().slice(0, 145));
  });
  const editor = {
    id: 'brief-editor',
    name: 'Kai Brooks',
    role: 'Editor',
    metadata: { responsibilities: ['Review drafts', 'Verify facts and sources'] },
    system_prompt: 'private profile data',
  };
  const task = {
    id: 'verify',
    name: 'Check citations',
    description: 'private task notes',
    agent_id: editor.id,
  };
  const workflow = {
    id: 'edition',
    name: 'Morning brief',
    nodes: [
      { id: 'start', node_type: 'task', name: 'Collect references' },
      { id: 'check', node_type: 'task', task_id: task.id, name: 'Proofread' },
      { id: 'archive', node_type: 'task', name: 'File the edition' },
    ],
    edges: [
      { id: 'in', source_node_id: 'start', target_node_id: 'check' },
      {
        id: 'out',
        source_node_id: 'check',
        target_node_id: 'archive',
        condition: 'private branch',
      },
    ],
    task_definitions: [task],
  };
  const run = {
    id: 'brief-review',
    workflow_id: workflow.id,
    current_node_id: 'check',
    trigger_type: 'schedule',
  };
  let pending = false;
  await page.route('**/workflows', (r) => r.fulfill({ json: { items: [workflow] } }));
  await page.route('**/executions/active', (r) =>
    r.fulfill({
      json: { items: [{ ...run, status: pending ? 'waiting_for_approval' : 'running' }] },
    })
  );
  await page.route('**/executions', (r) => r.fulfill({ json: { items: [] } }));
  await page.route('**/executions?*', (r) => r.fulfill({ json: { items: [] } }));
  // Send headers immediately, like an idle SSE connection. Holding the HTTP
  // request itself open would instead test the API client's connection timeout.
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes('/executions/brief-review/stream')) return original(input, init);
      return Promise.resolve(
        new Response(new ReadableStream(), {
          headers: { 'content-type': 'text/event-stream' },
        })
      );
    };
  });
  await page.route('**/executions/brief-review/events*', (r) =>
    r.fulfill({
      json: {
        items: ['execution.started', 'task.started', 'execution.failed'].map(
          (event_type, sequence) => ({
            execution_id: sequence === 2 ? 'other-run' : 'brief-review',
            sequence: sequence + 1,
            event_type,
            agent_id: editor.id,
            payload: { message: 'private run notes' },
          })
        ),
      },
    })
  );
  await page.route('**/api/main-agent/monitor', (r) =>
    r.fulfill({
      json: {
        active_profile: null,
        pending_approvals: pending
          ? [
              {
                id: 'approve-edition',
                summary: 'Release the brief',
                status: 'pending',
                target_type: 'execution',
                target_id: run.id,
                requested_by_agent_id: editor.id,
              },
            ]
          : [],
      },
    })
  );
  await open(page, '/observatory', layout, [editor]);
  await expect(page).toHaveTitle(/Agency/i);
  await expect(
    page.getByRole('region', { name: 'Browse office', exact: true })
  ).toBeVisible();
  await expect(
    page
      .getByRole('group', { name: 'Floor mini-map' })
      .getByRole('button', { name: 'Follow Kai Brooks' })
  ).toBeVisible({ timeout: 20000 });
  await capture(page, 'agent-floor');
  await page.getByRole('button', { name: /^Kai Brooks Level/ }).click();
  const panel = page.getByRole('region', { name: 'Selection details' });
  const portrait = panel.locator(':scope > div:first-child > [aria-hidden="true"]').first();
  await expect(portrait).toBeVisible();
  await expect(portrait).toHaveCSS('width', '52px');
  await expect(panel).toContainText('Verify facts and sources');
  await expect(panel).toContainText('Check citations');
  await expect(panel).toContainText('Scheduled run');
  await expect(panel).toContainText('Now in');
  await expect(panel).not.toContainText('private');
  await panel.scrollIntoViewIfNeeded();
  const connections = page.getByRole('region', { name: 'Workflow connections' });
  await expect(connections).toContainText('Collect references');
  await expect(connections).toContainText('Possible next');
  await expect(connections).not.toContainText('private');
  await capture(page, 'agent-step');
  await connections.scrollIntoViewIfNeeded();
  await capture(page, 'workflow');
  await page.getByRole('button', { name: 'Replay activity' }).click();
  const replay = page.getByRole('region', { name: 'Activity replay' });
  await expect(replay).toContainText('1 of 2');
  await expect(replay).toContainText('Run started');
  await replay.getByRole('button', { name: 'Next event' }).click();
  await expect(replay).toContainText('Task started');
  await expect(replay).not.toContainText('private');
  await capture(page, 'replay');
  await replay.getByRole('button', { name: 'Exit replay' }).click();
  const camera = page.getByLabel('Office camera', { exact: true });
  const picker = page.getByLabel('Camera view', { exact: true });
  await picker.selectOption('auto');
  await expect(camera).toHaveAttribute('data-camera-zoom', '2.750', { timeout: 10000 });
  pending = true;
  await expect(panel).toContainText('Release the brief', { timeout: 12000 });
  await expect(panel).toContainText('A decision is needed');
  await expect(camera).toHaveAttribute('data-camera-zoom', '3.350', { timeout: 10000 });
  await picker.selectOption('floor');
  await expect(camera).toHaveAttribute('data-camera-mode', 'floor');
  await page.getByRole('button', { name: /^Kai Brooks Level/ }).click();
  await expect(panel).not.toContainText('Scheduled run');
  await expect(panel.getByRole('link', { name: 'Review request' })).toHaveAttribute(
    'href',
    /approval=approve-edition/
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await panel.scrollIntoViewIfNeeded();
  await expect(panel).toContainText('Kai Brooks');
  await expect(portrait).toHaveCSS('height', '52px');
  const browse = page.getByRole('region', { name: 'Browse office', exact: true });
  const bounds = await browse.boundingBox();
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(844 - 68);
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const attention = page
    .locator('details')
    .filter({ has: page.getByText('Needs attention (1)', { exact: true }) });
  await expect(attention.getByRole('link', { name: 'Review · Release the brief' })).toHaveAttribute(
    'href',
    /approval=approve-edition/
  );
  await capture(page, 'agent-review');
  await attention.scrollIntoViewIfNeeded();
  await capture(page, 'approval-queue');
  await expect(connections).toContainText('File the edition');
  expect(await connections.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  pending = false;
  await expect(panel).toContainText('Scheduled run', { timeout: 15000 });
  await expect(panel.getByRole('link', { name: 'Review request' })).toHaveCount(0);
  await expect(panel).not.toContainText('Release the brief');
  await expect(attention).toHaveCount(0);
  await expect(page.locator('nextjs-portal [data-nextjs-dialog-overlay]')).toHaveCount(0);
  expect(issues).toEqual([]);
});

test('inspects furniture, follows a seated agent, and preserves the scene in fullscreen', async ({
  page,
}) => {
  await open(page, '/observatory');
  const camera = page.getByLabel('Office camera', { exact: true });
  const details = page.getByRole('region', { name: 'Selection details' });
  await expect(page.getByRole('button', { name: /Office tester Level 1/ })).toBeVisible({
    timeout: 15000,
  });
  await expect(
    page
      .getByRole('group', { name: 'Floor mini-map' })
      .getByRole('button', { name: 'Follow Office tester' })
  ).toBeVisible({ timeout: 15000 });
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await camera.click({ position: await tile(camera, 4.6, 6.3) });
  await expect(details).toBeHidden();
  await button(page, 'Office directory').press('Enter');
  await button(page, 'Browse').click();
  await expect(details).toContainText(/sofa/i);
  await button(details, 'Room').click();
  await expect(button(details, 'Room')).toHaveAttribute('aria-pressed', 'true');
  await capture(page, 'furniture');
  await button(details, 'Next item').click();
  await expect(details.getByRole('heading')).not.toContainText(/sofa/i);
  await button(details, 'View room').click();
  await expect(details.getByRole('heading')).toHaveText('Reception');
  const map = page.getByRole('group', { name: 'Floor mini-map' });
  await button(page, 'Enlarge mini-map').click();
  await button(map, 'View Pantry').press('Enter');
  await expect(details.getByRole('heading')).toHaveText('Pantry');
  await button(map, 'Follow Office tester').click({ timeout: 15000 });
  await button(details, 'Pause follow').click();
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  await button(details, 'Follow agent').click();
  await expect(camera).toHaveAttribute('data-camera-mode', 'agent');
  await details.getByText(/Movement history \([1-9]/).click();
  await expect(details).toContainText('Last seen');
  const canvas = await camera.locator('canvas').elementHandle();
  await button(page, 'Enter fullscreen').click();
  await expect(button(page, 'Exit fullscreen')).toBeVisible();
  await expect(details).toContainText('Office tester');
  await capture(page, 'fullscreen');
  await button(page, 'Exit fullscreen').click();
  await expect(button(page, 'Enter fullscreen')).toBeVisible();
  expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true);
  await button(details, 'View station').click();
  await expect(details.getByRole('group', { name: 'Preview scope' })).toBeVisible();
  await button(page, 'Level 2').click();
  await expect(details).toHaveCount(0);
});

async function dashboardData(page: Page) {
  // Use a known review and schedule so these checks never depend on a user's queue.
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({
      json: {
        active_profile: null,
        pending_approvals: [
          {
            id: 'approve-edition',
            summary: 'Release the brief',
            status: 'pending',
            target_type: 'execution',
            target_id: 'brief-review',
            requested_by_agent_id: '000-office-e2e',
          },
        ],
      },
    })
  );
  for (const endpoint of ['workflows', 'executions', 'executions?*', 'executions/active']) {
    await page.route('**/' + endpoint, (route) => route.fulfill({ json: { items: [] } }));
  }
  await page.route('**/schedules', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 'morning',
            name: 'Morning brief',
            workflow_id: 'edition',
            enabled: true,
            next_fire_at: new Date(Date.now() + 3600000).toISOString(),
          },
        ],
      },
    })
  );
}
test('workspace fits the office, opens stations and keeps ordinary clicks clear', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  await open(page, '/workspace');
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await expect.poll(async () => (await camera.boundingBox())?.height).toBe(960);
  await expect(page.getByRole('banner')).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Workspace sidebar' })).toHaveCount(0);
  await button(page, 'Running work').click();
  await expect(page.getByRole('link', { name: 'All runs' })).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Up next').click();
  await expect(page.getByRole('link', { name: /Morning brief/ })).toHaveAttribute(
    'href',
    '/workflows/edition'
  );
  await page.keyboard.press('Escape');
  await expect(
    button(page.getByRole('group', { name: 'Office stations' }), 'Start voice')
  ).toBeVisible();
  await expect(page.locator('[data-voice-companion]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Voice', exact: true })).toHaveCount(0);
  await capture(page, 'workspace-floor');
  await button(page, 'Office directory').click();
  await capture(page, 'directory');
  await button(page, 'All pages').click();
  await expect(button(page, 'Close navigation menu')).toBeVisible();
  await button(page, 'Close navigation menu').click();
  await button(page, 'Needs attention').click();
  await expect(page.getByRole('link', { name: 'Open monitor' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Review', exact: true })).toHaveAttribute(
    'href',
    '/operations/main-agent-monitor?approval=approve-edition#approval-inbox'
  );
  // The review panel leaves the sofa exposed so another object can dismiss it.
  await camera.click({ position: await tile(camera, 4.6, 6.3) });
  await expect(page.getByRole('region', { name: 'Needs attention' })).toBeHidden();
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  await expect(page.getByRole('region', { name: 'Selection details' })).toBeHidden();
  await expect(page.getByText(/^My views/)).toBeHidden();
  await camera.press('Home');
  await button(page, 'Office directory').click();
  await button(page, 'Browse').click();
  await expect(page.getByText(/^My views/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/^My views/)).toBeHidden();
  await page.getByRole('link', { name: 'Runs', exact: true }).click();
  await expect(page).toHaveURL(/\/runs$/, { timeout: 30000 });
  await expect(page.getByRole('heading', { name: 'Runs', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Observatory' })).toHaveCount(0);
  await expect(camera).toHaveCount(0);
  await page.goto('/runs?view=observatory&floor=map%3Alevel-2');
  await expect(page).toHaveURL(/\/workspace\?floor=map%3Alevel-2$/);
  await expect(camera).toHaveAttribute('data-floor', 'map:level-2', { timeout: 30000 });
  await expect(button(page, 'Handoffs')).toBeVisible();
  await capture(page, 'workspace-upstairs');
});

test('mobile directory keeps saved views on demand in the full-height office', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let settingsData = { lighting: 'day', ambient: false, bookmarks: [] };
  await page.route('**/api/observatory/views?*', (route) => {
    if (route.request().method() === 'PUT') settingsData = route.request().postDataJSON();
    return route.fulfill({ json: settingsData });
  });
  await dashboardData(page);
  await open(page, '/workspace');
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect.poll(async () => (await camera.boundingBox())?.height).toBe(844);
  await expect(button(page, 'Running work')).toBeVisible({ timeout: 30000 });
  await capture(page, 'mobile-floor');
  await button(page, 'Office directory').click();
  await button(page, 'Browse').click();
  await page.getByText(/^My views/).click();
  await page.getByLabel('Save current view').fill('Morning desk');
  await button(page, 'Save').click();
  await expect(button(page, 'Morning desk · Level 1')).toBeVisible();
  await page.getByText(/^My views/).click();
  await button(page, 'Items').click();
  await page.getByLabel('Search items').fill('rug');
  await page.getByRole('button', { name: /rug/i }).first().click();
  await expect(page.getByRole('region', { name: 'Selection details' })).toContainText(/rug/i);
  await capture(page, 'mobile-browse');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Selection details' })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('builder selects two items, rotates, undoes and redoes without publishing', async ({
  page,
}) => {
  await open(page, '/observatory/builder');
  const canvas = page.getByLabel('Observatory Phaser canvas').locator('canvas');
  await button(page, 'Fit floor').click();
  await button(page, 'Multi-select').click();
  const tools = page.getByRole('group', { name: 'Furniture tools' });
  await expect(button(page, 'Multi-select')).toHaveAttribute('aria-pressed', 'true');
  await canvas.click({ position: await tile(canvas, 2.4, 5.3) });
  await expect(button(page, 'Multi-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('0 selected');
  await canvas.click({ position: await tile(canvas, 1.5, 6.25) });
  await expect(tools).toContainText('1 selected');
  await canvas.click({ position: await tile(canvas, 18.5, 8.25) });
  await expect(tools).toContainText('2 selected');
  await button(tools, 'Duplicate selection').click();
  await expect(tools.getByRole('alert')).toHaveCount(0);
  await expect(button(page, 'Undo')).toBeEnabled();
  await button(tools, 'Rotate artwork').click();
  await expect(button(page, 'Undo')).toBeEnabled();
  await expect(page.getByText(/Rotated artwork 90°/)).toBeVisible();
  await capture(page, 'builder');
  await button(page, 'Undo').click();
  await expect(button(page, 'Redo')).toBeEnabled();
  await button(page, 'Redo').click();
  await expect(button(page, 'Undo')).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, 'Fit floor').click();
  await capture(page, 'builder-small');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('builder snaps a palette drop and undoes it', async ({ page }) => {
  await open(page, '/observatory/builder');
  const canvas = page.getByLabel('Observatory Phaser canvas').locator('canvas');
  await button(page, 'Fit floor').click();
  const search = page.getByPlaceholder(/Search desks/);
  await search.fill('Small Office Plant');
  const plant = page
    .locator('[data-group-id] button[draggable=true]')
    .filter({ hasText: /small office plant/i })
    .first();
  await expect(plant).toBeVisible();
  // Reception's old test position would isolate the aisle behind the desk.
  await expect(
    page.getByLabel('Observatory Phaser canvas').locator('[aria-busy="false"] > canvas')
  ).toBeVisible({ timeout: 20000 });
  await plant.hover();
  await page.mouse.down();
  await plant.hover({ position: { x: 2, y: 2 } });
  const aisle = await tile(canvas, 2.4, 5.4);
  await canvas.hover({ position: aisle });
  await canvas.hover({ position: { ...aisle, x: aisle.x + 1 } });
  await expect(page.getByRole('status').filter({ hasText: 'walking aisle' })).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole('alert').filter({ hasText: 'walking aisle' })).toBeVisible();
  await expect(button(page, 'Undo')).toBeDisabled();
  await plant.hover();
  await page.mouse.down();
  await plant.hover({ position: { x: 2, y: 2 } });
  const occupied = await tile(canvas, 4.4, 3.4);
  await canvas.hover({ position: occupied });
  await canvas.hover({ position: { ...occupied, x: occupied.x + 1 } });
  await expect(page.getByRole('status').filter({ hasText: 'Aligned to (5, 3)' })).toBeVisible();
  await capture(page, 'placement-alignment');
  await page.mouse.up();
  await capture(page, 'drop');
  await expect(button(page, 'Undo')).toBeEnabled();
  await expect(page.getByText('5,3', { exact: true })).toBeVisible();
  await canvas.dragTo(canvas, {
    sourcePosition: await tile(canvas, 5.5, 3.4),
    targetPosition: await tile(canvas, 5.5, 4.4),
  });
  await expect(page.getByText('5,4', { exact: true })).toBeVisible();
  await button(page, 'Undo').click();
  await expect(button(page, 'Redo')).toBeEnabled();
});

test('builder previews both sides, cancels and undoes a shared doorway in one step', async ({
  page,
}) => {
  await open(page, '/observatory/builder');
  const canvas = page
    .getByLabel('Observatory Phaser canvas')
    .locator('[aria-busy="false"] > canvas');
  await button(page, 'Fit floor').click();
  const checks = page.locator('summary').filter({ hasText: 'Layout checks' });
  const preview = page.getByRole('group', { name: 'Doorway preview' });
  await canvas.click({ position: await tile(canvas, 0.9, 2.4) });
  await button(page, 'Door tool').click();
  const edge = await tile(canvas, 6.85, 4.6);
  await canvas.click({ position: edge });
  await expect(preview).toContainText('Reception');
  await expect(preview).toContainText('Common Work Area');
  await expect(preview).toContainText('(7, 4)');
  await expect(button(page, 'Undo')).toBeDisabled();
  await button(preview, 'Cancel').click();
  await expect(preview).toBeHidden();
  await expect(button(page, 'Undo')).toBeDisabled();
  await canvas.click({ position: edge });
  await button(preview, 'Connect rooms').click();
  await expect(preview).toBeHidden();
  await expect(checks).toContainText('0 alerts');
  await button(page, 'Undo').click();
  await expect(button(page, 'Undo')).toBeDisabled();
  await expect(button(page, 'Redo')).toBeEnabled();
  await expect(checks).toContainText('0 alerts');
});

test('builder reroutes a blocked one-sided doorway through layout checks', async ({ page }) => {
  await open(page, '/observatory/builder');
  const canvas = page
    .getByLabel('Observatory Phaser canvas')
    .locator('[aria-busy="false"] > canvas');
  await button(page, 'Fit floor').click();
  const checks = page.locator('summary').filter({ hasText: 'Layout checks' });
  const preview = page.getByRole('group', { name: 'Doorway preview' });
  await canvas.click({ position: await tile(canvas, 0.9, 2.4) });
  await button(page, 'Door tool').click();
  // A scrolled workspace changes the canvas origin without firing ResizeObserver.
  await canvas.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await canvas.click({ position: await tile(canvas, 6.85, 6.6) });
  await expect(preview).toContainText('Blocked by');
  await expect(preview).toContainText('(6, 4)');
  await capture(page, 'door-guide0');
  await button(preview, 'This side only').click();
  await expect(checks).toContainText('2 alerts');
  // The unfinished door also leaves one isolated walkable tile behind the sofa.
  await checks.click();
  await expect(page.getByText(/Reception has an isolated walkable area/)).toBeVisible();
  await page.getByRole('button', { name: /Open the west wall of Common Work Area/ }).click();
  await expect(preview).toContainText('Move the door to (6, 4)');
  await capture(page, 'door-repair0');
  await button(preview, 'Use nearby opening').click();
  await expect(checks).toContainText('0 alerts');
  await button(page, 'Undo').click();
  await expect(checks).toContainText('2 alerts');
  await button(page, 'Undo').click();
  await expect(checks).toContainText('0 alerts');
  await expect(button(page, 'Undo')).toBeDisabled();
});

test('decorates a meeting space without changing any furniture already in place', async ({
  page,
}) => {
  const source = structuredClone(layout);
  const floor = source.world.maps[0];
  const room = floor.rooms.find((r: { name: string }) => r.name === 'Planning Lounge');
  floor.objects = floor.objects.filter(
    (o: { roomId?: string; assetId: string; render?: { depth?: number } }) =>
      o.roomId !== room.id ||
      !(o.render?.depth === 12 || (o.render?.depth ?? 18) <= 2 || /plant|fern|lamp/.test(o.assetId))
  );
  await open(page, '/observatory/builder', source);
  await button(page, 'Setup library').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Furnish room').click();
  await dialog.getByLabel('Plan', { exact: true }).selectOption('decorate', { timeout: 4000 });
  await dialog.getByLabel('Room', { exact: true }).selectOption({ label: 'Planning Lounge' });
  await dialog.getByLabel('Density', { exact: true }).selectOption('detailed');
  await button(dialog, 'Preview arrangement').click();
  await expect(dialog.getByText('Decor', { exact: true })).toBeVisible();
  await capture(page, 'decorated');
  await button(dialog, 'Apply to draft').click();
  const read = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('observatory:layout:draft:v1') ?? '{}').world?.maps[0]
          .objects
    );
  await expect.poll(async () => (await read())?.length).toBeGreaterThan(floor.objects.length);
  expect((await read()).slice(0, floor.objects.length)).toEqual(floor.objects);
  await button(page, 'Undo').click();
  await expect.poll(read).toEqual(floor.objects);
});
test('furnishes a partial pantry, previews walking routes and undoes the whole arrangement', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const key = 'observatory:layout:draft:v1';
  const draft = structuredClone(layout);
  const floor = draft.world.maps[0];
  const pantry = 'room:level-1-pantry';
  type Item = { roomId?: string; runtime?: { role?: string } };
  floor.objects = floor.objects.filter(
    (o: Item) =>
      o.roomId !== pantry ||
      ['pantry-counter', 'pantry-fridge', 'floor-covering'].includes(o.runtime?.role ?? '')
  );
  floor.agents = floor.agents.filter((a: Item) => a.roomId !== pantry);
  await page.addInitScript(
    ([key, raw]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
    },
    [key, JSON.stringify(draft)]
  );
  await open(page, '/observatory/builder');
  await expect(page).toHaveTitle(/.+/);
  const count = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).world.maps[0].objects.length, key);
  await button(page, 'Setup library').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Furnish room').click();
  const room = dialog.getByLabel('Room', { exact: true });
  await room.selectOption({ label: 'Pantry' });
  const preview = button(dialog, 'Preview arrangement');
  const apply = button(dialog, 'Apply to draft');
  await preview.click();
  await expect(dialog).toContainText('Breakfast table for two');
  await expect(dialog).not.toContainText('Compact coffee bar');
  await expect(dialog.getByText('Walking path', { exact: true })).toBeVisible();
  await expect(dialog.locator('polyline').first()).toBeVisible();
  await expect(apply).toBeEnabled();
  await capture(page, 'open-furnish');
  await room.selectOption({ label: 'Runtime Lab' });
  await expect(apply).toHaveCount(0);
  await preview.click();
  await expect(dialog.getByRole('status')).toContainText('already has');
  await room.selectOption({ label: 'Pantry' });
  await page.setViewportSize({ width: 390, height: 844 });
  await preview.click();
  await preview.click();
  await expect(dialog).toContainText('Breakfast table for two');
  await expect(apply).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await capture(page, 'open-furnish-small');
  expect(await count()).toBe(floor.objects.length);
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect.poll(count).toBeGreaterThan(floor.objects.length);
  await button(page, 'Fit floor').click();
  await capture(page, 'open-furnished');
  await button(page, 'Undo').click();
  await expect.poll(count).toBe(floor.objects.length);
  await expect(button(page, 'Undo')).toBeDisabled();
  expect(errors).toEqual([]);
});
// Wait on the actual SVG images. Asset requests can still be pending after a theme switch.
async function waitForGardenArt(grid: Locator) {
  await grid.locator('image').first().waitFor({ state: 'attached' });
  await grid.locator('image').evaluateAll(async (nodes) => {
    await Promise.all(
      nodes.map((node) => {
        if ('decode' in node && typeof node.decode === 'function') return node.decode();
        const image = new Image();
        image.src = node.getAttribute('href')!;
        return image.decode();
      })
    );
  });
}

test('finds the new courtyard from a single office and returns to the garden overview', async ({
  page,
}) => {
  await open(page, '/observatory');
  const scene = page.getByRole('region', { name: 'Campus grounds' });
  await button(scene, 'Explore grounds').click();
  const view = page.getByRole('region', { name: 'Outdoor view' });
  const grid = view.getByLabel('Outdoor grid');
  await expect(grid.locator('[data-facade]')).toHaveCount(1);
  const overview = await grid.getAttribute('viewBox');
  await waitForGardenArt(grid);
  if (process.env.OFFICE_SCREENSHOTS)
    await grid.screenshot({ path: process.env.OFFICE_SCREENSHOTS + '/office-garden.png' });
  await view.getByLabel('Outdoor object').selectOption('shelter@17,3');
  await expect(grid).not.toHaveAttribute('viewBox', overview!);
  await expect(grid.locator('[data-selected] image')).toHaveAttribute('href', /\/pergola\.png$/);
  await grid.press('0');
  await expect(grid).toHaveAttribute('viewBox', overview!);
  await expect(view.getByLabel('Outdoor object')).toHaveValue('');
});

test('edits garden tiles, follows an outdoor visit and restores the indoor camera', async ({
  page,
}) => {
  test.setTimeout(160000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      errors.push(m.text());
  });
  await open(page, '/observatory/builder');
  await button(page, 'Setup library').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Campus').click();
  await dialog.getByLabel('Building for Level 2').fill('Studio');
  await dialog.getByLabel('Campus pattern').selectOption('grove');
  await button(dialog, 'Generate grounds').click();
  await expect(dialog.getByRole('status').filter({ hasText: 'path tiles' })).toBeVisible();
  await dialog.getByLabel('Landscape tool').selectOption('flowers');
  const grid = dialog.getByLabel('Outdoor grid');
  await grid.focus();
  await grid.press('Enter');
  await expect(dialog.getByRole('status').filter({ hasText: 'Placed flowers' })).toBeVisible();
  await capture(page, 'grounds-editor');
  await button(dialog, 'Apply campus to draft').click();
  const read = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('observatory:layout:draft:v1') ?? '{}'));
  await expect.poll(async () => (await read())?.world?.grounds?.lots.length).toBe(2);
  const campus = await read();
  expect(campus.world.grounds.lots[0].door).toBe(2);
  expect(campus.world.grounds.items).toContainEqual({ kind: 'flowers', x: 0, y: 0 });
  await button(page, 'Undo').click();
  await expect.poll(async () => (await read())?.world?.grounds).toBeUndefined();
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({ json: { active_profile: null, pending_approvals: [] } })
  );
  await page.route('**/executions/active', (route) => route.fulfill({ json: { items: [] } }));
  await open(page, '/observatory', campus, [
    { id: '000-office-e2e', name: 'Office tester', role: 'Assistant' },
    { id: '001-office-e2e', name: 'Lunch guest', role: 'Assistant' },
  ]);
  expect(await page.title()).toBeTruthy();
  const scene = page.getByRole('region', { name: 'Campus grounds' });
  await button(scene, 'Explore grounds').click();
  const view = page.getByRole('region', { name: 'Outdoor view' });
  const canvas = view.getByLabel('Outdoor grid');
  await expect(page).toHaveURL(/\/workspace\/?$/);
  await expect(canvas.locator('image[href$="/garden/cafeteria.png"]')).toHaveCount(1);
  await expect(canvas.locator('image[href$="/garden/pergola.png"]')).toHaveCount(1);
  await expect(canvas.locator('image[href$="/garden/shelter.png"]')).toHaveCount(2);
  await waitForGardenArt(canvas);
  await view.scrollIntoViewIfNeeded();
  await capture(page, 'garden-overview');
  const before = await canvas.getAttribute('viewBox');
  await canvas.focus();
  await canvas.press('+');
  await expect(canvas).not.toHaveAttribute('viewBox', before!);
  const zoom = await canvas.getAttribute('viewBox');
  await canvas.press('ArrowRight');
  await expect(canvas).not.toHaveAttribute('viewBox', zoom!);
  const object = view.getByLabel('Outdoor object');
  await object.selectOption('games@20,11');
  await expect(canvas.locator('[data-selected] image')).toHaveAttribute('href', /\/games\.png$/);
  await button(view, 'Fit grounds').click();
  await expect(canvas).toHaveAttribute('viewBox', before!);
  await expect(object).toHaveValue('');
  await object.selectOption('games@20,11');
  await button(view, 'Close facility').click();
  await expect(button(view, 'Reopen')).toBeVisible();
  await page.reload();
  await button(page, 'Office directory').click({ timeout: 30000 });
  await button(page, 'Browse').click();
  await button(scene, 'Explore grounds').click({ timeout: 30000 });
  await object.selectOption('games@20,11');
  await button(view, 'Reopen').click();
  await expect(button(view, 'Close facility')).toBeVisible();
  await button(view, 'Back inside').click();
  await page.getByRole('button', { name: /Office tester Level 1/ }).click();
  await page.getByLabel('Garden activity').selectOption('3,11');
  await page.getByLabel('Garden companion').selectOption('001-office-e2e');
  await button(page, 'Visit garden').click();
  await expect(view).toContainText('2 outside', { timeout: 40000 });
  await expect(view).toBeVisible();
  await view.scrollIntoViewIfNeeded();
  await expect(canvas.locator('svg[viewBox] image[style*="--stride"]').first()).toBeVisible();
  await capture(page, 'garden-arrival');
  await expect(view).toContainText('Office tester · Lunch', { timeout: 12000 });
  await expect(view).toContainText('Lunch guest · Lunch', { timeout: 12000 });
  await object.selectOption('cafeteria@3,11');
  await expect(button(view, 'Close facility')).toBeDisabled();
  await expect(canvas.locator('[data-in-use]')).toHaveCount(1);
  await expect(canvas.locator('svg[viewBox] image')).toHaveCount(2);
  // The outdoor view replaces the indoor inspector for the duration of the visit.
  await expect(view.getByText('Office tester · Lunch', { exact: true })).toBeVisible();
  await expect(view.getByText('Lunch guest · Lunch', { exact: true })).toBeVisible();
  await capture(page, 'garden-walk');
  await page.setViewportSize({ width: 390, height: 844 });
  await view.scrollIntoViewIfNeeded();
  const fit = await button(view, 'Fit grounds').boundingBox();
  const map = await canvas.boundingBox();
  expect(fit!.y + fit!.height).toBeLessThanOrEqual(map!.y);
  await capture(page, 'garden-mobile');
  await expect(scene).toContainText('0 outside', { timeout: 28000 });
  await expect(view).toBeHidden();
  expect(errors).toEqual([]);
});

test('redesigns a room as one reversible edit with a responsive comparison', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Simulate a hand-assembled draft with three full desks along the back
  // wall. Leave the middle workstation assigned and the lower half empty.
  const draft = structuredClone(layout);
  const first = draft.world.maps[0];
  const roomId = first.rooms.find((r: { name: string }) => r.name === 'Common Work Area').id;
  type Part = {
    roomId?: string;
    id: string;
    runtime?: { role?: string; targetObjectId?: string };
    position: { x: number; y: number };
  };
  const outside = (o: Part) => o.roomId !== roomId;
  const desks = first.objects
    .filter((o: Part) => !outside(o) && o.runtime?.role === 'workstation')
    .slice(0, 3);
  first.objects = first.objects.filter(
    (o: Part) =>
      outside(o) || desks.some((d: Part) => d.id === o.id || d.id === o.runtime?.targetObjectId)
  );
  for (const o of first.objects.filter((o: Part) => !outside(o))) {
    const index = desks.findIndex((d: Part) => d.id === o.id || d.id === o.runtime?.targetObjectId);
    o.position.x -= index;
  }
  first.agents = first.agents.filter(
    (a: Part) => outside(a) || a.runtime?.targetObjectId === desks[1].id
  );
  for (const a of first.agents.filter((o: Part) => !outside(o))) a.position.x--;
  const key = 'observatory:layout:draft:v1';
  await page.addInitScript(
    ([k, raw]) => {
      if (!localStorage.getItem(k)) localStorage.setItem(k, raw);
    },
    [key, JSON.stringify(draft)]
  );
  await open(page, '/observatory/builder');
  await expect(page).toHaveTitle(/Observatory/);
  await button(page, 'Setup library').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Furnish room').click();
  const plan = dialog.getByLabel('Plan', { exact: true });
  await expect(plan).toHaveValue('add');
  await plan.selectOption('redesign');
  await dialog.getByLabel('Room', { exact: true }).selectOption({ label: 'Common Work Area' });
  const preview = button(dialog, 'Preview arrangement');
  const apply = button(dialog, 'Apply to draft');
  const density = dialog.getByLabel('Density', { exact: true });
  await density.selectOption('open');
  await preview.click();
  await expect(dialog.getByText('Current room')).toBeVisible();
  await density.selectOption('balanced');
  await expect(apply).toHaveCount(0);
  await preview.click();
  await expect(dialog.getByText('Proposed layout')).toBeVisible();
  await expect(dialog.getByText('Moved', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Decor', { exact: true })).toBeVisible();
  // A straight vertical SVG line has a zero-width bounding box in Chromium.
  const proposed = dialog.locator('figure').last();
  expect(await proposed.locator('polyline').count()).toBeGreaterThan(1);
  await expect(proposed.locator('circle').first()).toBeVisible();

  await capture(page, 'open-redesign');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(apply).toBeInViewport();
  await expect
    .poll(() =>
      dialog.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          el.getBoundingClientRect().right <= window.innerWidth
      )
    )
    .toBe(true);
  await capture(page, 'open-redesign-small');
  expect(
    await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).world.maps[0].objects, key)
  ).toEqual(first.objects);
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 960 });
  const objects = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.world.maps[0].objects, key);
  await expect.poll(async () => (await objects())?.length).toBeGreaterThan(first.objects.length);
  const after = await objects();
  expect(after.filter(outside)).toEqual(first.objects.filter(outside));
  expect(
    after.some(
      (o: { id: string; position: { x: number; y: number } }, i: number) =>
        i < first.objects.length &&
        o.id === first.objects[i].id &&
        (o.position.x !== first.objects[i].position.x ||
          o.position.y !== first.objects[i].position.y)
    )
  ).toBe(true);
  await expect(page.locator('summary').filter({ hasText: 'Layout checks' })).toContainText(
    '0 alerts'
  );
  await button(page, 'Fit floor').click();
  await capture(page, 'open-redesigned');
  await button(page, 'Undo').click();
  await expect.poll(objects).toEqual(first.objects);
  await expect(button(page, 'Undo')).toBeDisabled();
  await button(page, 'Redo').click();
  await expect.poll(objects).toEqual(after);
  expect(errors).toEqual([]);
});

test('redesigns one floor, checks stairs and restores the entire draft in one step', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page, '/observatory/builder');
  await expect(page).toHaveTitle(/Observatory/);
  const key = 'observatory:layout:draft:v1';
  const draft = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.world.maps, key);
  const start = (await draft()) ?? layout.world.maps;
  await button(page, 'Fit floor').click();
  await capture(page, 'open-floor-start');
  await button(page, 'Setup library').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Redesign floor').click();
  await expect(dialog).toContainText(start[0].name);
  const preview = button(dialog, 'Preview arrangement');
  const apply = button(dialog, 'Apply to draft');
  await preview.click();
  await expect(dialog.getByText('Current floor', { exact: true })).toBeVisible();
  await expect(dialog).toContainText('Stairs up to level 2');
  await expect(dialog).toContainText('All levels connected');
  await dialog.getByLabel('Density').selectOption('detailed');
  await expect(apply).toHaveCount(0);
  await preview.click();
  await expect(dialog.getByText('Proposed floor', { exact: true })).toBeVisible();
  await expect(dialog.locator('figure').last().locator('polyline').first()).toBeAttached();
  await expect(dialog).toContainText('Executive Work Room');
  await dialog.locator('summary').first().click();
  await expect(dialog.locator('details[open] p').first()).toBeVisible();
  await expect(dialog.locator('polygon[fill="#fef0cf"]')).toHaveCount(2);
  await capture(page, 'open-floor');
  await dialog.locator('summary').first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(apply).toBeInViewport();
  await expect
    .poll(() =>
      dialog.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth
      )
    )
    .toBe(true);
  await capture(page, 'open-floor-small');
  expect((await draft()) ?? start).toEqual(start);
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect.poll(draft).not.toEqual(start);
  const edited = await draft();
  expect(edited[1]).toEqual(start[1]);
  expect(edited[0].objects).not.toEqual(start[0].objects);
  expect(edited[0].agents).toEqual(start[0].agents);
  await button(page, 'Fit floor').click();
  const checks = page.locator('summary').filter({ hasText: 'Layout checks' });
  await expect(checks).toContainText('0 alerts');
  await checks.click();
  await expect(page.getByText(/Stairs up to level 2/)).toBeVisible();
  await capture(page, 'open-floor-applied');
  await button(page, 'Undo').click();
  await expect.poll(draft).toEqual(start);
  await button(page, 'Redo').click();
  await expect.poll(draft).toEqual(edited);
  await page.getByLabel('Editing floor').selectOption(start[1].id);
  await button(page, 'Setup library').click();
  await button(dialog, 'Furnish room').click();
  await dialog.getByLabel('Plan', { exact: true }).selectOption('floor');
  await preview.click();
  await expect(dialog).toContainText('Stairs down to level 1');
  await expect(dialog).toContainText('Medium Meeting Room');
  await capture(page, 'open-floor-2');
  await dialog.getByLabel('Close library').click();
  expect(await draft()).toEqual(edited);
  expect(errors).toEqual([]);
});

test('previews the whole building, traces walks and applies every floor as one draft edit', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, '/observatory/builder');
  await expect(page).toHaveTitle(/Observatory/);
  const key = 'observatory:layout:draft:v1';
  const read = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.world.maps, key);
  const start = (await read()) ?? layout.world.maps;
  await button(page, 'Setup library').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Redesign building').click();
  const preview = button(dialog, 'Preview building');
  const apply = button(dialog, 'Apply building to draft');
  await preview.click();
  await expect(dialog).toContainText('1 stair connection checked both ways');
  await dialog.getByLabel('Density').selectOption('detailed');
  await expect(apply).toHaveCount(0);
  await preview.click();
  const levels = dialog.getByRole('navigation', { name: 'Building levels' }).getByRole('button');
  await expect(levels).toHaveCount(2);
  await expect(dialog).toContainText('Stairs up to level 2');
  await dialog.getByText('Trace a room-to-room walk').click();
  await expect(dialog).toContainText('walking tiles · 1 flight');
  await dialog
    .getByLabel('To room', { exact: true })
    .selectOption({ label: 'L2 · Medium Meeting Room' });
  await expect(levels.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog).toContainText('Stairs down to level 1');
  const path = dialog.locator('figure').last().locator('polyline');
  await expect(path).toHaveCount(1);
  await capture(page, 'open-building-route');
  await levels.first().click();
  await expect(dialog).toContainText('Stairs up to level 2');
  await dialog.getByText('Trace a room-to-room walk').click();
  await expect(path.nth(2)).toBeAttached();
  await dialog.locator('summary').filter({ hasText: 'Reception' }).first().click();
  await expect(dialog.locator('polygon[fill="#fef0cf"]')).toHaveCount(2);
  await capture(page, 'open-building');
  await dialog.locator('summary').filter({ hasText: 'Reception' }).first().click();
  expect((await read()) ?? start).toEqual(start);
  await page.setViewportSize({ width: 390, height: 844 });
  await levels.last().click();
  await expect
    .poll(() =>
      dialog.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth
      )
    )
    .toBe(true);
  await apply.scrollIntoViewIfNeeded();
  await capture(page, 'open-building-small');
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(read).not.toEqual(start);
  const after = await read();
  for (const [i, m] of start.entries()) {
    expect(after[i].objects).not.toEqual(m.objects);
    expect(after[i].agents).toEqual(m.agents);
    expect(after[i].rooms).toEqual(m.rooms);
    expect(after[i].stairs).toBeUndefined();
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await button(page, 'Undo').click();
  await expect.poll(read).toEqual(start);
  await button(page, 'Redo').click();
  await expect.poll(read).toEqual(after);
  await page.reload();
  await page.getByLabel('Editing floor').selectOption(after[1].id);
  await expect(page.locator('summary').filter({ hasText: 'Layout checks' })).toContainText(
    '0 alerts'
  );
  expect(await read()).toEqual(after);
  expect(errors).toEqual([]);
});

test('follows an agent through a transfer floor to level three and back home', async ({ page }) => {
  test.setTimeout(125000);
  const [first, second] = layout.world.maps;
  const third = {
    ...first,
    id: 'map:top',
    name: 'Level 3 - Studio',
    rooms: first.rooms.map((r: { name: string }) => ({
      ...r,
      name: r.name.replace('Level 1', 'Level 3'),
    })),
  };
  const building = { ...layout, world: { ...layout.world, maps: [first, second, third] } };
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, '/observatory', building);
  const details = page.getByRole('region', { name: 'Selection details' });
  const map = page.getByRole('group', { name: 'Floor mini-map' });
  await button(map, 'Follow Office tester').click({ timeout: 20000 });
  await button(details, 'Visit Level 3').click();
  await expect(details).toContainText('Taking the stairs to Level 3');
  const floor = (n: number) =>
    button(page.getByRole('group', { name: 'Floor', exact: true }), 'Level ' + n);
  for (const n of [2, 3, 2, 1]) {
    await expect(floor(n)).toHaveAttribute('aria-pressed', 'true', { timeout: 40000 });
    await expect(button(map, 'Follow Office tester')).toBeAttached();
    if (n === 3) {
      await expect(details).toContainText('Visiting');
      await capture(page, 'open-building-visit');
    }
  }
  await expect(button(details, 'Visit Level 3')).toBeVisible({ timeout: 38000 });
  expect(errors).toEqual([]);
});

test('mounts the restored building on the canvas when the floor id matches the bundled office', async ({
  page,
}) => {
  const [first, second] = layout.world.maps;
  const empty = {
    ...first,
    agents: [],
    objects: [],
    rooms: first.rooms.map((r: { name: string }, index: number) =>
      index ? r : { ...r, name: 'Reading lounge' }
    ),
  };
  const draft = { ...layout, world: { ...layout.world, maps: [empty, second] } };
  await page.addInitScript(
    (value) => localStorage.setItem('observatory:layout:draft:v1', JSON.stringify(value)),
    draft
  );
  await open(page, '/observatory/builder');
  await page.reload();
  const canvas = page
    .getByLabel('Observatory Phaser canvas')
    .locator('[aria-busy="false"] > canvas');
  await expect(canvas).toBeVisible();
  await button(page, 'Fit floor').click();
  // The default office has a selectable sofa here. The restored draft has
  // bare floor, so the same click must select the new room instead.
  await canvas.click({ position: await tile(canvas, 1.5, 6.25) });
  await expect(page.getByLabel('Selected room canvas guide')).toContainText('Reading lounge', {
    timeout: 4000,
  });
});

test('optimizes a building, invalidates a stale plan and restores a furnished reserve floor', async ({
  page,
}) => {
  test.setTimeout(145000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  const methods: string[] = [];
  let revision = 1;
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({ json: { active_profile: null } })
  );
  await page.route('**/api/observatory/seating?*', (route) => {
    methods.push(route.request().method());
    return route.fulfill({ json: { assignments: [], revision: String(revision) } });
  });
  // An exact second floor is a deliberate import case with repeated local IDs.
  const source = structuredClone(layout);
  const first = source.world.maps[0];
  first.agents = [];
  for (const room of first.rooms) delete room.runtime;
  const second = structuredClone(first);
  second.id = 'map:annex';
  second.name = 'Level 2 - Annex';
  source.world.maps = [first, second];
  await open(page, '/observatory/builder', source);
  await expect(page).toHaveTitle(/Observatory/);
  await page.route('**/agents', (route) =>
    route.fulfill({ json: { items: [{ id: 'staff-1', role: 'Engineer', name: 'Developer' }] } })
  );
  const read = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('observatory:layout:draft:v1') ?? '{}').world
    );
  const dialog = page.getByRole('dialog');
  const launch = async () => {
    await button(page, 'Setup library').click();
    await button(dialog, 'Optimize building').click();
    await expect(dialog.getByRole('region', { name: 'Building utilization' })).toContainText(
      '1 agent'
    );
  };
  await launch();
  const preview = button(dialog, 'Preview optimization');
  const apply = button(dialog, 'Apply optimization to draft');
  await preview.click();
  await expect(apply).toBeVisible();
  await expect(dialog).toContainText('Reserve Level 2 - Annex');
  await capture(page, 'optimized');
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1);
  await dialog.getByText('Inspect stored floor', { exact: true }).click({ timeout: 5000 });
  await expect(dialog.locator('details[open] > svg').first()).toBeVisible({ timeout: 5000 });
  await capture(page, 'optimization-mobile');
  await dialog.getByText('Inspect stored floor', { exact: true }).click();
  await page.setViewportSize(desktop);
  revision++;
  await button(dialog, 'Refresh roster').click();
  await expect(apply).toHaveCount(0);
  await dialog.getByText('Room protection', { exact: true }).click();
  await button(dialog, 'Protect L2 · Pantry').click();
  await preview.click();
  await expect(dialog).toContainText('No safe');
  await expect(apply).toHaveCount(0);
  await button(dialog, 'Release L2 · Pantry').click();
  await dialog.getByText('Room protection', { exact: true }).click();
  await preview.click();
  await apply.click();
  await expect.poll(async () => (await read())?.maps.length).toBe(1);
  expect((await read()).reserveFloors).toEqual([second]);
  expect((await read()).maps[0]).toEqual(first);
  await launch();
  await button(dialog, 'Preview restoration').click();
  await apply.click();
  await expect.poll(async () => (await read())?.maps).toEqual(source.world.maps);
  await button(page, 'Undo').click();
  await expect.poll(async () => (await read())?.maps.length).toBe(1);
  await button(page, 'Undo').click();
  await expect
    .poll(async () => (await read())?.maps ?? source.world.maps)
    .toEqual(source.world.maps);
  expect([...new Set(methods)]).toEqual(['GET']);
  expect(errors).toEqual([]);
});

test('expands for a new department and restores the exact previous office on Undo', async ({
  page,
}) => {
  test.setTimeout(150000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({ json: { active_profile: null } })
  );
  let revision = 1;
  const methods: string[] = [];
  await page.route('**/api/observatory/seating?*', (route) => {
    methods.push(route.request().method());
    return route.fulfill({ json: { overrides: [], assignments: [], revision: String(revision) } });
  });
  const empty = structuredClone(layout);
  for (const floor of empty.world.maps) floor.agents = [];
  await open(page, '/observatory/builder', empty);
  const people = [{ id: 'staff-1', name: 'Developer', role: 'Engineer' }];
  await page.route('**/agents', (route) => route.fulfill({ json: { items: people } }));
  const read = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('observatory:layout:draft:v1') ?? '{}').world
    );
  const d = page.getByRole('dialog');
  await button(page, 'Setup library').click();
  await button(d, 'Generate building').click();
  await d.getByLabel('Plan for', { exact: true }).selectOption('live');
  await button(d, 'Preview building').click();
  await button(d, 'Replace draft building').click({ timeout: 30000 });
  await expect.poll(async () => (await read())?.maps.length).toBe(1);
  const before = await read();
  await button(page, 'Setup library').click();
  await button(d, 'Expand building').click();
  await expect(d).toContainText('Enough desks');
  const preview = button(d, 'Preview expansion');
  await expect(d.getByLabel('New floor theme')).toHaveCount(0);
  await expect(preview).toBeDisabled();
  people.push({ id: 'staff-2', name: 'Artist', role: 'Designer' });
  await button(d, 'Refresh roster').click();
  await expect(d).toContainText('Creative');
  await preview.click();
  const apply = button(d, 'Apply expansion to draft');
  await expect(apply).toBeVisible({ timeout: 30000 });
  // Even if total headcount is unchanged, the live seat revision matters.
  revision++;
  await button(d, 'Refresh roster').click();
  await expect(apply).toHaveCount(0);
  await preview.click();
  await expect(apply).toBeVisible({ timeout: 30000 });
  await expect(
    d.getByRole('navigation', { name: 'Building levels' }).getByRole('button')
  ).toHaveCount(2);

  await capture(page, 'expansion');
  await d.getByText('Trace a room-to-room walk').click();
  await expect(d).toContainText('1 flight');
  await d.getByText('Trace a room-to-room walk').click();
  expect(await read()).toEqual(before);
  await apply.click();
  await expect.poll(async () => (await read())?.maps.length).toBe(2);
  const after = await read();
  expect(after.maps[0]).toEqual(before.maps[0]);
  expect(JSON.stringify(after)).not.toContain('staff-2');
  await button(page, 'Undo').click();
  await expect.poll(read).toEqual(before);
  expect([...new Set(methods)]).toEqual(['GET']);
  expect(errors).toEqual([]);
});

test('sizes a building for live departments and discards stale previews', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({ json: { active_profile: { agent_id: 'main-sample', name: 'Lead' } } })
  );
  const methods: string[] = [];
  await page.route('**/api/observatory/seating?*', (route) => {
    methods.push(route.request().method());
    return route.fulfill({ json: { overrides: [{ id: 'role-1', department: 'Support' }] } });
  });
  await open(page, '/observatory/builder');
  const people = [
    { id: 'role-1', name: 'Override', role: 'Designer' },
    { id: 'role-2', name: 'Developer', role: 'Engineer' },
    { id: 'role-3', name: 'Inactive', role: 'Researcher', enabled: false },
  ];
  await page.route('**/agents', (route) => route.fulfill({ json: { items: people } }));
  const d = page.getByRole('dialog');
  await button(page, 'Setup library').click();
  await button(d, 'Generate building').click();
  await d.getByLabel('Plan for', { exact: true }).selectOption('live');
  const summary = d.getByRole('region', { name: 'Department assignments' });
  await expect(summary).toContainText('3 agents · 3 departments');
  await expect(summary).toContainText('Support');
  await expect(summary).toContainText('Engineering');
  await expect(summary).toContainText('Leadership');
  await d.getByLabel('Spares per team').selectOption('1');
  await expect(summary).toContainText('6 dedicated desks');
  await button(d, 'Preview building').click();
  const apply = button(d, 'Replace draft building');
  await expect(apply).toBeVisible({ timeout: 25000 });
  await expect(summary).toContainText('2 desks');
  people.push({ id: 'role-4', name: 'Extra', role: 'Engineer' });
  await button(d, 'Refresh roster').click();
  await expect(summary).toContainText('4 agents · 3 departments');
  await expect(apply).toHaveCount(0);
  await expect(d.getByLabel('Spares per team')).toHaveValue('1');
  await expect(summary).toContainText('7 dedicated desks');
  await button(d, 'Preview building').click();
  await expect(apply).toBeVisible({ timeout: 25000 });
  await apply.click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('observatory:layout:draft:v1') ?? '{}';
        if (raw.includes('role-1') || raw.includes('main-sample')) return [];
        return JSON.parse(raw)
          .world?.maps.flatMap((m: { rooms: { runtime?: { department?: string } }[] }) =>
            m.rooms.map((r) => r.runtime?.department).filter(Boolean)
          )
          .sort();
      })
    )
    .toEqual(['Engineering', 'Leadership', 'Support']);
  expect([...new Set(methods)]).toEqual(['GET']);
  expect(errors).toEqual([]);
});

test('generates a new building from scratch and can restore the previous draft', async ({
  page,
}) => {
  test.setTimeout(135000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, '/observatory/builder');
  await expect(page).toHaveTitle(/Observatory/);
  const read = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('observatory:layout:draft:v1') ?? 'null')?.world
    );
  const start = (await read()) ?? layout.world;
  const dialog = page.getByRole('dialog');
  const launch = async () => {
    await button(page, 'Setup library').click();
    await button(dialog, 'Generate building').click();
    await dialog.getByLabel('Workstations', { exact: true }).selectOption('15');
    await expect(dialog.getByLabel('Theme', { exact: true })).toHaveCount(0);
  };
  const preview = button(dialog, 'Preview building');
  const replace = button(dialog, 'Replace draft building');
  const tabs = dialog.getByRole('navigation', { name: 'Building levels' }).getByRole('button');
  await launch();
  await dialog.getByLabel('Levels', { exact: true }).selectOption('1');
  await preview.click();
  await expect(dialog).toContainText('Choose at least 2 levels');
  await expect(replace).toHaveCount(0);
  await dialog.getByLabel('Levels', { exact: true }).selectOption('0');
  await preview.click();
  await expect(tabs).toHaveCount(3, { timeout: 25000 });
  await expect(dialog).toContainText('2 stair connections checked both ways');
  await expect(dialog).toContainText('15 team workstations');
  await expect(dialog).toContainText('Central corridor');
  await button(dialog, 'Generate another').click();
  await expect(dialog).toContainText('Central passage', { timeout: 25000 });
  await dialog.getByLabel('Layout', { exact: true }).selectOption('split');
  await expect(replace).toHaveCount(0);
  await button(dialog, 'Close library').click();
  expect((await read()) ?? start).toEqual(start);
  await launch();
  await dialog.getByLabel('Density').selectOption('detailed');
  await preview.click();
  await expect(tabs).toHaveCount(3, { timeout: 25000 });
  await expect(tabs.first()).toContainText('Welcome');
  await dialog.locator('summary').filter({ hasText: 'Team workspace' }).first().click();
  await expect(dialog.locator('polygon[fill="#fef0cf"]')).toHaveCount(1);
  await capture(page, 'open-generated');
  await dialog.getByText('Trace a room-to-room walk').click();
  await expect(dialog).toContainText('walking tiles · 2 flights');
  await tabs.nth(1).click();
  await expect(dialog.locator('figure polyline')).toHaveCount(1);
  await expect(dialog).toContainText('Stairs up to level 3');
  await expect(dialog).toContainText('Stairs down to level 1');
  await capture(page, 'open-generated-transfer');
  await page.setViewportSize({ width: 390, height: 844 });
  await tabs.last().click();
  await expect(dialog).toContainText('Connecting hall');
  await expect
    .poll(() =>
      dialog.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth
      )
    )
    .toBe(true);
  await replace.scrollIntoViewIfNeeded();
  await capture(page, 'open-generated-mobile');
  await replace.click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await read())?.maps.length).toBe(3);
  const saved = await read();
  expect(saved.grid.size).toEqual(saved.maps[0].size);
  for (const m of saved.maps) {
    expect(m.objects.length).toBeGreaterThan(12);
    expect(m.stairs).toBeUndefined();
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await button(page, 'Undo').click();
  await expect.poll(read).toEqual(start);
  await button(page, 'Redo').click();
  await expect.poll(read).toEqual(saved);
  await page.reload();
  const canvas = page
    .getByLabel('Observatory Phaser canvas')
    .locator('[aria-busy="false"] > canvas');
  for (const [i, m] of saved.maps.entries()) {
    await page.getByLabel('Editing floor').selectOption(m.id);
    await expect(canvas).toBeVisible({ timeout: 20000 });
    await expect(page.locator('summary').filter({ hasText: 'Layout checks' })).toContainText(
      '0 alerts'
    );
    await button(page, 'Fit floor').click();
    await capture(page, 'open-generated-' + i);
  }
  expect(await read()).toEqual(saved);
  expect(errors).toEqual([]);
});
