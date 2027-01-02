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
      localStorage.setItem('agency:user-preferences:v2', JSON.stringify({ home: 'workspace' }));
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
    await page.getByRole('button', { name: /^(Receptionist|Office directory)$/ }).click();
    await button(page, 'Browse').click();
  }
}

async function capture(page: Page, name: string) {
  if (process.env.OFFICE_SCREENSHOTS)
    await page.screenshot({ path: process.env.OFFICE_SCREENSHOTS + '/' + name + '.png' });
}

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });

// Center the floor and roster together. On phones the floor gets the whole row.
async function expectOfficeFit(page: Page, scene: Locator) {
  const header = page.getByRole('banner');
  const sidebar = page.getByRole('complementary', { name: 'Workspace sidebar' });
  const desktop = page.viewportSize()!.width >= 1024;
  await expect(header).toBeVisible();
  if (desktop) await expect(sidebar).toBeVisible();
  else {
    await expect(sidebar).toBeHidden();
    await expect(button(header, 'Open navigation menu')).toBeVisible();
  }
  const title = page.getByRole('heading', { name: 'Agents at work' });
  await expect(title).toBeVisible();
  await expect.poll(async () => {
    const bounds = await scene.boundingBox();
    const frame = await page.getByRole('group', { name: 'Office scene' }).boundingBox();
    const list = page.getByRole('region', { name: 'On this floor' });
    const roster = (await list.isVisible()) ? await list.boundingBox() : null;
    const heading = await title.boundingBox();
    const bar = await header.boundingBox();
    const rail = desktop ? await sidebar.boundingBox() : null;
    if (!bounds || !bar || !frame || !heading) return Infinity;
    const { width, height } = page.viewportSize()!;
    const left = rail ? rail.x + rail.width : 0;
    const right = roster && roster.x >= bounds.x + bounds.width
      ? roster.x + roster.width
      : bounds.x + bounds.width;
    return Math.max(
      Math.abs(bounds.x - frame.x), Math.abs(bounds.y - frame.y),
      Math.abs(bounds.width - frame.width), Math.abs(bounds.height - frame.height),
      Math.abs((bounds.x + right) / 2 - (width + left) / 2),
      left + 10 - bounds.x, bar.y + bar.height - bounds.y,
      heading.y + heading.height - bounds.y, bounds.y + bounds.height - height
    );
  }).toBeLessThanOrEqual(2);
}

async function expectWholeFloor(page: Page, camera: Locator) {
  await expectOfficeFit(page, camera);
  await expect(camera).toHaveAttribute('data-camera-mode', 'floor');
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
}

async function expectDockedRoster(camera: Locator, toggle: Locator) {
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeInViewport({ ratio: 1 });
  const scene = (await camera.boundingBox())!;
  const tab = (await toggle.boundingBox())!;
  expect(tab.width).toBeLessThanOrEqual(48);
  expect(Math.abs(tab.x + tab.width - scene.x - scene.width)).toBeLessThan(25);
  expect(tab.y).toBeGreaterThan(scene.y);
  expect(tab.y + tab.height).toBeLessThan(scene.y + scene.height);
  const board = (await button(camera.page(), 'Up next').boundingBox())!;
  expect(
    tab.x >= board.x + board.width ||
      tab.y + tab.height <= board.y ||
      tab.y >= board.y + board.height,
    'The dock must leave the Up next board clear'
  ).toBe(true);
}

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
  // Reload restores the selected desk on Level 2, which uses the directory sign.
  await expect(details).toContainText('Pinned · ' + target, {timeout:30000});
  await button(page, 'Office directory').press('Enter');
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
  // Only Level 1 offers the outside entrance. The floor picker remains available upstairs.
  await button(page, 'Level 1').click();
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
  // The campus directory is only available on the ground floor.
  await expect(outside).toBeHidden({ timeout: 12000 });
  await expect(button(page, 'Level 2')).toHaveAttribute('aria-pressed', 'true', { timeout: 9000 });
  const details = page.getByRole('region', { name: 'Selection details' });
  await expect(details.getByRole('heading').first()).toHaveText('Office tester');
  await expect(button(details, 'Pause follow')).toBeVisible();
});
async function weatherPreference(page: Page, enabled: boolean) {
  await open(page, '/observatory/builder');
  await button(page, 'Setup library').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Campus').click();
  const weather = dialog.getByRole('group', { name: 'Local weather' });
  await expect(weather.getByRole('radio', { name: enabled ? 'Off' : 'On' })).toBeChecked();
  await weather.getByRole('radio', { name: enabled ? 'On' : 'Off' }).check();
  await expect(dialog.getByRole('radio', { name: 'Auto' })).toBeChecked();
  await capture(page, 'campus-preferences');
}

test.describe('indoor lamps and outdoor weather', () => {
  test.use({ timezoneId: 'UTC', hasTouch: true });
  test('enters through the building, zooms around gestures and exits only from Level 1', async ({ page }) => {
    await dashboardData(page);
    const campus = structuredClone(layout);
    campus.world.maps[1].building = 'Studio';
    await open(page, '/workspace', campus);
    const door = button(page, 'Exit to garden');
    const garden = page.getByRole('region', { name: 'Outdoor view' });
    const grid = garden.getByLabel('Outdoor grid');
    const studio = button(garden, 'Enter Studio');
    const camera = page.getByLabel('Office camera', { exact: true });
    await door.press('Enter');
    await expect(grid).toBeFocused();
    await expect(page.getByRole('region', { name: 'On this floor' })).toHaveCount(0);
    await expectOfficeFit(page, grid);
    await expect(garden.getByRole('combobox')).toHaveCount(0);
    await expect(garden.getByRole('button', { name: /Back inside|weather|grounds/ })).toHaveCount(0);
    await waitForGardenArt(grid);
    await capture(page, 'world-garden');
    const initial = await grid.getAttribute('viewBox');
    await studio.hover();
    await page.mouse.wheel(0, -320);
    await expect(grid).not.toHaveAttribute('viewBox', initial!);
    const enlarged = await grid.getAttribute('viewBox');
    await page.mouse.down();
    await page.mouse.move(1190, 430, { steps: 5 });
    await page.mouse.up();
    await expect(grid).toBeVisible();
    await expect(grid).not.toHaveAttribute('viewBox', enlarged!);
    await page.mouse.wheel(0, 340);
    // Fitting the garden after a wheel gesture can differ by a few floating-point bits.
    const fitted = initial!.split(' ').map(Number);
    await expect.poll(async () => (await grid.getAttribute('viewBox'))?.split(' ').map(Number))
      .toEqual(fitted.map((value) => expect.closeTo(value, 8)));
    await studio.click();
    await expect(camera).toHaveAttribute('data-floor', 'map:level-2');
    await expect(door).toHaveCount(0);
    await camera.press('PageDown');
    await expect(camera).toHaveAttribute('data-floor', 'map:level-1');
    await expect(door).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await door.tap();
    const main = button(garden, 'Enter Main');
    await expect(main).toBeVisible();
    await waitForGardenArt(grid);
    await expectOfficeFit(page, grid);
    await capture(page, 'mobile-world');
    const fit = await grid.getAttribute('viewBox');
    const box = (await main.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const pinch = await page.context().newCDPSession(page);
    const move = async (span: number, start = false) => {
      await pinch.send('Input.dispatchTouchEvent', {
        type: start ? 'touchStart' : 'touchMove',
        touchPoints: [{ x, y: y - span, id: 1 }, { x, y: y + span, id: 2 }],
      });
    };
    await move(10, true);
    for (const span of [15, 23, 34, 50]) await move(span);
    await expect(grid).not.toHaveAttribute('viewBox', fit!);
    await capture(page, 'mobile-garden-zoom');
    for (const span of [33, 22, 12, 5, 2]) await move(span);
    await pinch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(grid).toHaveAttribute('viewBox', fit!);
    await main.tap();
    await expect(camera).toHaveAttribute('data-floor', 'map:level-1');
    await expect(button(page, 'Running work')).toBeVisible();
    await expect(camera).toBeFocused();
    await door.tap();
    await expect(grid).toBeVisible();
    await page.getByRole('region', {name:'Office summary'}).getByRole('button', {name:/Morning brief/}).tap();
    await expect(garden).toBeHidden();
    await expect(button(page,'Up next')).toHaveAttribute('aria-expanded','true');
  });

  test('keeps the floor clear, switches lamps, and follows local time only in the garden', async ({
    page,
  }) => {
    test.setTimeout(135000);
    await dashboardData(page);
    let data = {
      lighting: 'night',
      ambient: true,
      weather: 'snow',
      bookmarks: [],
    };
    await page.route('**/api/observatory/views?*', (route) => {
      if (route.request().method() === 'PUT')
        data = route.request().postDataJSON();
      return route.fulfill({ json: data });
    });
    await page.context().grantPermissions(['geolocation']);
    await page
      .context()
      .setGeolocation({ latitude: 12.34567, longitude: -20.75643 });
    const requests: URL[] = [];
    let code = 63;
    await page.route('https://api.open-meteo.com/**', (route) => {
      requests.push(new URL(route.request().url()));
      return route.fulfill({ json: { current: { weather_code: code } } });
    });
    await open(page, '/workspace', layout, [
      { id: 'sunny', name: 'Sunny', role: 'Assistant' },
    ]);
    const camera = page.getByLabel('Office camera', { exact: true });
    const clock = new Date();
    const hour = async (h: number) => {
      clock.setUTCHours(h, 0, 0, 0);
      await page.clock.setFixedTime(clock);
    };
    await hour(2);
    const lamp = page.locator('[data-lamp="object:level-1-common-a-lamp"]');
    const standing = page.locator(
      '[data-lamp="object:level-1-planning-lounge-floor-lamp"]'
    );
    await expect(lamp).toHaveAttribute('aria-pressed', 'false');
    await expect(
      page.locator('[data-period],[data-ambient],[data-night]')
    ).toHaveCount(0);
    await expect(camera.locator('canvas')).toHaveCSS('filter', 'none');
    await lamp.click();
    await standing.press('Enter');
    await expect(lamp).toHaveAttribute('aria-pressed', 'true');
    await expect(standing.locator('[data-lit]')).toHaveCSS('opacity', '1');
    await capture(page, 'lamp-glows');
    await camera.press('=');
    await expect(camera).not.toHaveAttribute('data-camera-zoom', '1.000');
    await camera.press('Home');
    await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await lamp.tap();
    await expect(lamp).toHaveAttribute('aria-pressed', 'false');
    await expect(lamp.locator('[data-lit]')).toHaveCSS('opacity', '0');
    await capture(page, 'mobile-lamp');
    await button(page, 'Receptionist').click();
    await button(page, 'Browse').click();
    await button(page, 'Reset indoor lamps to automatic').click();
    await expect(standing).toHaveAttribute('aria-pressed', 'false');
    await page.getByText(/^My views/).click();
    await expect(page.getByLabel('Lighting', { exact: true })).toHaveCount(0);
    await page.getByLabel('Garden routine').selectOption('social');
    await expect(page.getByLabel('Garden routine')).toHaveValue('social');
    await page.keyboard.press('Escape');
    await button(page, 'Receptionist').click();
    await button(page, 'Campus').click();
    const garden = page.getByRole('region', { name: 'Outdoor view' });
    const sky = garden.locator('[data-outside]');
    await expect(sky).toHaveAttribute('data-period', 'night');
    await expect(sky).toHaveAttribute('data-weather', 'clear');
    const outside = garden.locator('[data-outdoor-lamp]').first();
    const bulb = outside.locator('[data-lit]').first();
    await expect(bulb).toHaveAttribute('data-lit', 'true');
    await outside.locator('image').first().tap();
    await expect(bulb).toHaveAttribute('data-lit', 'false');
    expect(requests).toHaveLength(0);
    await button(garden, 'Enter Main').tap();
    await page.setViewportSize({ width: 1440, height: 960 });
    await weatherPreference(page, true);
    await open(page, '/workspace');
    await page.setViewportSize({ width: 390, height: 844 });
    await hour(2);
    expect(requests).toHaveLength(0);
    await button(page, 'Exit to garden').tap();
    await expect(sky).toHaveAttribute('data-weather', 'rain');
    expect(requests[0].searchParams.get('latitude')).toBe('12.3');
    expect(requests[0].searchParams.get('longitude')).toBe('-20.8');
    expect(
      await sky.evaluate((el) => el.getAnimations({ subtree: true }).length)
    ).toBe(0);
    await capture(page, 'rain-garden');
    code = 73;
    await hour(12);
    await expect(sky).toHaveAttribute('data-period', 'day');
    await expect(sky).toHaveAttribute('data-weather', 'snow');
    await expect(bulb).toHaveAttribute('data-lit', 'false');
    expect(requests).toHaveLength(2);
    await page.setViewportSize({ width: 1440, height: 960 });
    await capture(page, 'snow-garden');
    await button(garden, 'Enter Main').click();
    await expect(page.locator('[data-period]')).toHaveCount(0);
    await expect(camera.locator('canvas')).toHaveCSS('filter', 'none');
    await expect(lamp).toHaveAttribute('aria-pressed', 'false');
  });

  test('falls back to the local clock when location or weather is unavailable', async ({
    page,
  }) => {
    test.setTimeout(160000);
    await dashboardData(page);
    let calls = 0;
    await page.route('https://api.open-meteo.com/**', (route) => {
      calls++;
      return route.abort();
    });
    const builder = await page.context().newPage();
    await weatherPreference(builder, true);
    const weather = builder.getByRole('group', { name: 'Local weather' });
    const lamps = builder.getByRole('group', { name: 'Lamp defaults' });
    await page.addInitScript(() => {
      let denied = true;
      Object.defineProperty(navigator, 'geolocation', {
        value: {
          getCurrentPosition: (ok: PositionCallback, fail: () => void) => {
            if (denied) {
              denied = false;
              fail();
            } else
              ok({
                coords: { latitude: 12, longitude: 32 },
              } as GeolocationPosition);
          },
        },
      });
    });
    await page.bringToFront();
    await open(page, '/workspace');
    const lamp = page.locator('[data-lamp="object:level-1-planning-lounge-floor-lamp"]');
    await lamps.getByRole('radio', { name: 'On' }).check();
    await expect(lamp).toHaveAttribute('aria-pressed', 'true');
    await lamps.getByRole('radio', { name: 'Off' }).check();
    await expect(lamp).toHaveAttribute('aria-pressed', 'false');
    await lamps.getByRole('radio', { name: 'Auto' }).check();
    await button(page, 'Receptionist').click();
    await button(page, 'Campus').click();
    await expect(page.getByText(/Location unavailable/)).toBeVisible();
    expect(calls).toBe(0);
    await weather.getByRole('radio', { name: 'Off' }).check();
    await expect(page.getByText(/Location unavailable/)).toHaveCount(0);
    await expect(page.locator('[data-outside]')).toHaveAttribute('data-weather', 'clear');
    expect(calls).toBe(0);
    await weather.getByRole('radio', { name: 'On' }).check();
    await page.bringToFront();
    await expect(page.getByText(/Weather unavailable/)).toBeVisible();
    expect(calls).toBe(1);
    await expect(page.locator('[data-outside]')).toHaveAttribute(
      'data-weather',
      'clear'
    );
    await page.getByLabel('Outdoor grid').press('Escape');
    await expect(button(page, 'Running work')).toBeVisible();
  });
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
// Keep the observed roster stable through the full sampling interval even
// when a development server has no live workflow or approval feed.
async function openForObservation(page: Page) {
  await dashboardData(page);
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({ json: { active_profile: null, pending_approvals: [] } })
  );
  await open(page, '/observatory');
}

test('reviews room totals in the builder and discards them without publishing', async ({
  page,
}) => {
  test.setTimeout(140000);
  await openForObservation(page);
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
  await openForObservation(page);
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
  await report.getByText(/Furniture use · [1-9]\d* visited/).click({ timeout: 20000 });
  await expect(report).toContainText(/\d+ visits? · [\d.]+s total/);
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
  await expect(report).toContainText('Furniture use · 0 visited');
  await layer.selectOption('off');
  await expect(report).toHaveCount(0);
  await page.reload();
  // Home brings the receptionist back into view without changing the map layer.
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect(camera).toHaveAttribute('aria-busy', 'false', { timeout: 30000 });
  await camera.press('Home');
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await button(page, 'Receptionist').click();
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
  await camera.click({ position: await tile(camera, 5.5, 7.3) });
  await expect(details).toBeHidden();
  await button(page, 'Receptionist').press('Enter');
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

async function mockCompletionStream(page: Page, runId: string) {
  await page.addInitScript((id: string) => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (
        !String(input instanceof Request ? input.url : input).includes(
          '/executions/' + id + '/stream'
        )
      )
        return original(input, init);
      const stream = new ReadableStream({
        start(controller) {
          window.addEventListener(
            'finish-example',
            () => {
              const event = {
                execution_id: id,
                event_type: 'execution.completed',
                sequence: 3,
                timestamp: new Date().toISOString(),
                payload: {},
              };
              controller.enqueue(
                new TextEncoder().encode(
                  'data: ' + JSON.stringify(event) + '\n\n'
                )
              );
            },
            { once: true }
          );
        },
      });
      return Promise.resolve(
        new Response(stream, {
          headers: { 'content-type': 'text/event-stream' },
        })
      );
    };
  }, runId);
}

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
            id: 'weekly',
            name: 'Weekly digest',
            workflow_id: 'digest',
            enabled: true,
            next_fire_at: new Date(Date.now() + 7200000).toISOString(),
          },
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
test('simulated breaks yield to a live review and respect reduced motion', async ({ page }) => {
  await dashboardData(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let review = false;
  const actor = '000-office-e2e';
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({
      json: {
        active_profile: null,
        pending_approvals: review
          ? [{ id: 'proof', summary: 'Approve proof', status: 'pending', requested_by_agent_id: actor }]
          : [],
      },
    })
  );
  await open(page, '/workspace', layout, [
    { id: actor, name: 'Sunny', role: 'Coffee enthusiast' },
  ]);
  const coffee = button(page, 'Breaks');
  await expect(coffee).toHaveAttribute('data-hint', 'Breaks · 1', { timeout: 35000 });
  await coffee.click();
  await expect(page.getByText('Simulated breaks')).toBeVisible();
  await expect(page.getByText(/^Sunny · Make coffee/)).toBeVisible();
  await capture(page, 'idle-break');
  review = true;
  await expect(button(page, 'Needs attention')).toContainText('Approve proof', { timeout: 16000 });
  await expect(page.getByText('No breaks right now')).toBeVisible();
  await expect(coffee).toHaveAttribute('data-hint', 'Breaks');
  review = false;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(button(page, 'Needs attention')).not.toContainText('Approve proof', { timeout: 16000 });
  await expect(page.getByText('No breaks right now')).toBeVisible();
});

test('office reactions follow current events without replaying history', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await dashboardData(page);
  const actor = '000-office-e2e';
  const workflow = {
    id: 'greeting',
    name: 'Welcome',
    nodes: [
      { id: 'draft', node_type: 'task', agent_id: actor, name: 'Write reply' },
    ],
  };
  const started = new Date(Date.now() - 120000).toISOString();
  let review = false;
  let complete: string | undefined;
  const run = () => ({
    id: 'live-cue',
    workflow_id: 'greeting',
    current_node_id: 'draft',
    status: complete ? 'completed' : 'running',
    started_at: started,
    completed_at: complete,
  });
  await page.route('**/workflows', (route) =>
    route.fulfill({ json: { items: [workflow] } })
  );
  await page.route('**/executions/active', (route) =>
    route.fulfill({ json: { items: [run()] } })
  );
  await page.route('**/executions/live-cue/events*', (route) =>
    route.fulfill({ json: { items: [] } })
  );
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({
      json: {
        active_profile: { agent_id: actor, name: 'Office tester' },
        pending_approvals: review
          ? [
              {
                id: 'send',
                status: 'pending',
                summary: 'Send reply',
                requested_by_agent_id: actor,
              },
            ]
          : [],
      },
    })
  );
  await mockCompletionStream(page, 'live-cue');
  await open(page, '/workspace');
  await expect(button(page, 'Running work')).toContainText('Write reply', {
    timeout: 30000,
  });
  await expect(page.locator('[data-reaction]')).toHaveCount(0);
  await capture(page, 'typing');
  review = true;
  await expect(page.locator('[data-reaction="ring"]')).toBeVisible({
    timeout: 16000,
  });
  await expect(page.locator('[data-reaction="pin"]')).toBeVisible({
    timeout: 4000,
  });
  await capture(page, 'new-approval');
  complete = new Date().toISOString();
  await page.evaluate(() => window.dispatchEvent(new Event('finish-example')));
  await expect(page.locator('[data-reaction="print"]').first()).toBeVisible({
    timeout: 9500,
  });
  await capture(page, 'completed');
  await expect(page.locator('[data-reaction="print"]')).toHaveCount(0, {
    timeout: 6000,
  });
  await expect(page.locator('[data-reaction="pin"]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('[data-reaction="ring"]')).toHaveCSS(
    'animation-name',
    'none'
  );
  await button(page, 'Main Agent').click();
  await expect(page.locator('[data-reaction="ring"]')).toHaveCount(0);
});

test('collapsing the floor roster grows the canvas while keeping the whole floor visible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  await open(page, '/workspace');
  const camera = page.getByLabel('Office camera', { exact: true });
  const canvas = camera.locator('canvas');
  const roster = page.getByRole('region', { name: 'On this floor' });
  const toggle = roster.getByRole('button', { name: /On this floor/ });
  const agent = roster.getByRole('button', { name: /Office tester/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(agent).toBeVisible();
  const before = (await canvas.boundingBox())!;
  await camera.press('=');
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await expect(agent).toBeHidden();
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(before.width + 100);
  await expect.poll(async () => (await canvas.boundingBox())!.height).toBeGreaterThan(before.height);
  await expectWholeFloor(page, camera);
  await expectDockedRoster(camera, toggle);
  await expect(button(page, 'Fit floor')).toHaveCount(0);
  await capture(page, 'roster-collapsed');
  await camera.press('PageUp');
  await expect(camera).toHaveAttribute('data-floor', 'map:level-2');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expectWholeFloor(page, camera);
  await camera.press('=');
  await expect(camera).not.toHaveAttribute('data-camera-zoom', '1.000');
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expectWholeFloor(page, camera);
  await expect(camera).toHaveAttribute('data-floor', 'map:level-2');
  await camera.press('PageDown');
  await expect(camera).toHaveAttribute('data-floor', 'map:level-1');
  await expect(agent).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const height = (await roster.boundingBox())!.height;
  await toggle.click();
  await expect(agent).toBeHidden();
  expect((await roster.boundingBox())!.height).toBeLessThan(height);
  await expectWholeFloor(page, camera);
  await expectDockedRoster(camera, toggle);
  await capture(page, 'roster-collapsed-mobile');
  await toggle.click();
  await expect(agent).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  const landscape = (await canvas.boundingBox())!;
  await toggle.click();
  await expectWholeFloor(page, camera);
  await expectDockedRoster(camera, toggle);
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(landscape.width);
  expect((await canvas.boundingBox())!.height).toBeGreaterThanOrEqual(landscape.height);
  await capture(page, 'roster-collapsed-landscape');
});

test('hovering the dock previews agents without moving the camera or saving an expanded roster', async ({ page }) => {
  await dashboardData(page);
  const people = ['Editor', 'Writer', 'Planner', 'Research assistant', 'Office tester'].map(
    (name, i) => ({ id: i ? 'staff-' + i : '000-office-e2e', name, role: 'Assistant' })
  );
  await open(page, '/workspace', layout, people);
  const camera = page.getByLabel('Office camera', { exact: true });
  const canvas = camera.locator('canvas');
  const roster = page.getByRole('region', { name: 'On this floor' });
  const toggle = roster.getByRole('button', { name: /On this floor/ });
  const agent = roster.getByRole('button', { name: /Office tester/ });
  await toggle.click();
  await expectWholeFloor(page, camera);
  await camera.press('=');
  await camera.press('ArrowUp');
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  const bounds = (await canvas.boundingBox())!;
  const zoom = await camera.getAttribute('data-camera-zoom');
  await toggle.hover();
  await expect(agent).toBeVisible();
  await agent.hover();
  await expect(agent).toBeInViewport({ ratio: 1 });
  expect((await agent.boundingBox())!.x).toBeLessThan(bounds.x + bounds.width - 100);
  expect(await canvas.boundingBox()).toEqual(bounds);
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  await expect(camera).toHaveAttribute('data-camera-zoom', zoom!);
  await capture(page, 'roster-hover');
  await page.mouse.move(bounds.x + 10, bounds.y + 10);
  await expect(agent).toBeHidden();
  await toggle.hover();
  await expect(agent).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(agent).toBeHidden();
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  await camera.hover();
  await toggle.hover();
  await expect(agent).toBeVisible();
  await page.mouse.move(0, 0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(toggle).toBeVisible({ timeout: 30000 });
  await expectWholeFloor(page, camera);
  await expectDockedRoster(camera, toggle);
  await toggle.hover();
  await expect(agent).toBeVisible();
  await toggle.click();
  await camera.hover();
  await expect(agent).toBeVisible();
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
});

test('selecting an agent in the roster preview returns focus to the dock after chat', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  await open(page, '/workspace');
  const camera = page.getByLabel('Office camera', { exact: true });
  const roster = page.getByRole('region', { name: 'On this floor' });
  const toggle = roster.getByRole('button', { name: /On this floor/ });
  const agent = roster.getByRole('button', { name: /Office tester/ });
  await toggle.press('Enter');
  await expectWholeFloor(page, camera);
  await toggle.hover();
  await expect(agent).toBeVisible();
  await agent.click();
  await expect(page.getByRole('dialog', { name: 'Office tester' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(agent).toBeHidden();
  await expectWholeFloor(page, camera);
});

test('the roster uses spare width and fits five agents without shrinking the office', async ({ page }) => {
  // Hold height steady so both the canvas and roster must benefit from extra width.
  await page.setViewportSize({ width: 1536, height: 1024 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  const staff = [
    'Editor',
    'Writer',
    'Planner',
    'Research assistant · Live reports',
    'Assistant · Document review',
  ].map((name, i) => ({ id: i ? 'staff-' + i : '000-office-e2e', name, role: 'Assistant' }));
  await open(page, '/workspace', layout, staff);
  const roster = page.getByRole('region', { name: 'On this floor' });
  const camera = page.getByLabel('Office camera', { exact: true });
  const entries = roster.getByRole('button').filter({ hasNotText: 'On this floor' });
  await expect(entries).toHaveCount(staff.length);
  await expectOfficeFit(page, camera);
  const initial = (await camera.boundingBox())!;
  const compact = (await roster.boundingBox())!;
  await page.setViewportSize({ width: 1920, height: 1024 });
  await expectOfficeFit(page, camera);
  const wider = (await roster.boundingBox())!;
  expect(wider.width).toBeGreaterThan(compact.width);
  const desktop = (await camera.boundingBox())!;
  expect(desktop.width).toBeGreaterThan(initial.width);
  expect(desktop.height).toBeGreaterThanOrEqual(initial.height - 1);
  await page.setViewportSize({ width: 2559, height: 1266 });
  await expectOfficeFit(page, camera);
  const wide = (await roster.boundingBox())!;
  expect(wide.width).toBeGreaterThan(wider.width);
  expect(wide.width).toBeLessThan((await camera.boundingBox())!.width / 3);
  await expect(entries.first()).toBeInViewport({ ratio: 1 });
  await expect(entries.last()).toBeInViewport({ ratio: 1 });
  await capture(page, 'wide-roster');
});

test('a wide canvas fills the workspace and reclaims the whole roster column', async ({ page }) => {
  await page.setViewportSize({ width: 2559, height: 1266 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  await open(page, '/workspace');
  const camera = page.getByLabel('Office camera', { exact: true });
  const canvas = camera.locator('canvas');
  const roster = page.getByRole('region', { name: 'On this floor' });
  const toggle = roster.getByRole('button', { name: /On this floor/ });
  const sidebar = page.getByRole('complementary', { name: 'Workspace sidebar' });
  const available = page.viewportSize()!.width - (await sidebar.boundingBox())!.width;
  await expectOfficeFit(page, camera);
  const before = (await canvas.boundingBox())!;
  const column = (await roster.boundingBox())!.width;
  expect(before.width + column).toBeGreaterThan(available * 0.95);
  await toggle.click();
  await expectWholeFloor(page, camera);
  await expect(button(page, 'Running work')).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'Needs attention')).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => (await canvas.boundingBox())!.width)
    .toBeGreaterThan(before.width + column);
  const after = (await canvas.boundingBox())!;
  expect(after.width).toBeGreaterThan(available * 0.97);
  expect(after.height).toBeGreaterThan(before.height);
  await capture(page, 'wide-canvas');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expectWholeFloor(page, camera);
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeLessThan(after.width);
  await toggle.click();
  await expectOfficeFit(page, camera);
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await expect(button(page, 'Fill width')).toHaveCount(0);
  // Click the receptionist through the station layer after the canvas resizes.
  const bounds = (await camera.boundingBox())!;
  const greeter = await tile(camera, 3, 3.4);
  await page.mouse.click(bounds.x + greeter.x, bounds.y + greeter.y);
  await expect(button(page, 'All pages')).toBeVisible();
});

test('roster and camera framing survive reloads and a return to the Observatory', async ({ page }) => {
  await page.setViewportSize({ width: 2559, height: 1266 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  await open(page, '/workspace');
  const camera = page.getByLabel('Office camera', { exact: true });
  const toggle = page.getByRole('button', { name: /On this floor/ });
  const sidebar = page.getByRole('complementary', { name: 'Workspace sidebar' });
  const returnToOffice = async () => {
    await sidebar.getByRole('link', { name: 'Runs', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Runs', exact: true })).toBeVisible();
    await sidebar.getByRole('link', { name: 'Observatory', exact: true }).click();
    await expect(camera).toHaveAttribute('data-floor', 'map:level-1', { timeout: 30000 });
  };
  await toggle.click();
  await expectWholeFloor(page, camera);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false', { timeout: 30000 });
  await expectWholeFloor(page, camera);
  await expectDockedRoster(camera, toggle);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expectWholeFloor(page, camera);
  await camera.press('=');
  await camera.press('ArrowUp');
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  await returnToOffice();
  await expectDockedRoster(camera, toggle);
  await expectWholeFloor(page, camera);
  await toggle.click();
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await camera.press('=');
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true', { timeout: 30000 });
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await returnToOffice();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await expectOfficeFit(page, camera);
});

test('a busy roster keeps the floor visible and shows a stale feed without claiming agents are idle', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await dashboardData(page);
  const staff = Array.from({ length: 22 }, (_, i) => ({
    id: 'worker-' + i,
    name: 'Research assistant ' + (i + 1),
    role: 'Assistant',
  }));
  await page.route('**/executions/active', (route) => route.fulfill({ status: 503 }));
  await open(page, '/workspace', layout, staff);
  const camera = page.getByLabel('Office camera', { exact: true });
  const roster = page.getByRole('region', { name: 'On this floor' });
  const feed = page.getByRole('region', { name: 'Office summary' }).getByRole('status');
  await expect(feed).toHaveText('Updates delayed');
  await expect(roster).not.toContainText('Idle');
  await expect(roster).not.toContainText('Updates delayed');
  const count = await roster.getByRole('button', { name: /Research assistant/ }).count();
  await expect(roster.getByRole('heading')).toContainText(String(count));
  await expectOfficeFit(page, camera);
  const last = roster.getByRole('button').last();
  await expect(last).not.toBeInViewport();
  await last.focus();
  await expect(last).toBeInViewport();
  await expectOfficeFit(page, camera);
  await capture(page, 'busy-roster');
});

test('live boards show work, reviews and upcoming runs together in the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  const people = [
    { id: 'brief-editor', name: 'Kai Brooks', role: 'Editor' },
    { id: 'brief-writer', name: 'Nia Chen', role: 'Writer' },
    { id: '000-office-e2e', name: 'Mira Lee', role: 'Reviewer' },
  ];
  const steps = ['Verify sources', 'Draft summary', 'Check images'];
  const workflow = {
    id: 'edition',
    name: 'Daily briefing',
    nodes: steps.map((name, i) => ({
      id: 'step-' + i,
      node_type: 'task',
      name,
      agent_id: people[i].id,
    })),
  };
  let advanced = false;
  await page.route('**/workflows', (route) => route.fulfill({ json: { items: [workflow] } }));
  await page.route('**/executions/active', (route) =>
    route.fulfill({
      json: {
        items: [0, 1].map((i) => ({
          id: 'office-board-' + i,
          workflow_id: workflow.id,
          current_node_id: 'step-' + (!i && advanced ? 2 : i),
          status: 'running',
          started_at: new Date(Date.now() - 60000 * (i + 1)).toISOString(),
        })),
      },
    })
  );
  await page.route('**/executions/office-board-*/events*', (route) =>
    route.fulfill({ json: { items: [] } })
  );
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!/executions\/office-board-\d+\/stream/.test(url)) return original(input, init);
      return Promise.resolve(
        new Response(new ReadableStream(), { headers: { 'content-type': 'text/event-stream' } })
      );
    };
  });
  await open(page, '/workspace', layout, people);
  const work = button(page, 'Running work');
  const review = button(page, 'Needs attention');
  const next = button(page, 'Up next');
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect(work).toContainText('Kai Brooks', { timeout: 20000 });
  await expect(work).toContainText('Verify sources');
  await expect(work).toHaveAccessibleDescription(/Kai Brooks.*Verify sources/);
  await expect(work).toContainText('Nia Chen');
  await expect(work).toContainText('Draft summary');
  await expect(review).toContainText('Release the brief');
  await expect(review).toContainText('Mira Lee');
  await expect(next).toContainText('Morning brief');
  await expect(next).toContainText('Weekly digest');
  await expect(next).toContainText(/\d{2}:\d{2}/);
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  const summary = page.getByRole('region', { name: 'Office summary' });
  const roster = page.getByRole('region', { name: 'On this floor' });
  await expect(summary.getByRole('status')).toHaveText('Live');
  await expect(roster.getByRole('button', { name: /Kai Brooks/ })).toContainText('Verify sources');
  await expect(roster.getByRole('button', { name: /Mira Lee/ })).toContainText('Awaiting approval');
  await expect(page.getByRole('combobox', { name: /floor|level/i })).toHaveCount(0);
  const running = summary.getByRole('button', { name: /Kai and Nia/ });
  const approval = summary.getByRole('button', { name: /Mira.*approval/ });
  const scheduled = summary.getByRole('button', { name: /Morning brief/ });
  await expect(running).toContainText('Daily briefing');
  await expect(scheduled).toContainText(/\d{2}:\d{2}/);
  await camera.press('=');
  await camera.press('=');
  for (const [link, station] of [[running,work],[approval,review],[scheduled,next]] as const) {
    await link.click();
    await expect(station).toHaveAttribute('aria-expanded','true');
    await expect(station).toBeInViewport();
    await expect(button(page, 'Close office panel')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
    await expect(camera).toHaveAttribute('data-camera-zoom','1.000');
  }
  const checkFit = async (width: number, height: number, level: number) => {
    await page.setViewportSize({ width, height });
    await expectOfficeFit(page, camera);
    const list = (await roster.boundingBox())!;
    const scene = (await camera.boundingBox())!;
    if (width >= 1024) {
      expect(list.x).toBeGreaterThan(scene.x + scene.width);
      expect(list.width).toBeLessThan(scene.width / 3);
    } else if (width < 540) {
      expect(list.y).toBeGreaterThan(scene.y + scene.height);
      expect(scene.width).toBeGreaterThan(width - 44);
    }
    if (level === 2) await expect(roster).not.toContainText('Kai Brooks');
    await expect(button(page, 'Running work')).toBeVisible();
    await expect(button(page, 'Needs attention')).toBeVisible();
    await expect(button(page, 'Up next')).toBeVisible();
    await expect
      .poll(
        async () =>
          page.getByRole('group', { name: 'Office stations' }).evaluate((group) => {
            const signs = Array.from(group.querySelectorAll('button,a'), (el) => ({
              name: el.getAttribute('aria-label'),
              box: el.getBoundingClientRect(),
            }));
            const problems: string[] = [];
            for (const [i, { name, box: b }] of signs.entries()) {
              if (
                b.left < -1 ||
                b.top < -1 ||
                b.right > innerWidth + 1 ||
                b.bottom > innerHeight + 1
              )
                problems.push(name + ' clipped');
              for (const { name: other, box: a } of signs.slice(i + 1)) {
                if (
                  Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
                  Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1
                )
                  problems.push(name + ' overlaps ' + other);
              }
            }
            return problems;
          }),
        { message: 'Level ' + level + ' at ' + width + ' × ' + height }
      )
      .toEqual([]);
    // Each visible glint should be tappable, even if it straddles a frame.
    const map = layout.world.maps[level - 1].size;
    const area = (await camera.boundingBox())!;
    const tileSize = Math.min(area.width / map.width, area.height / map.height);
    await expect
      .poll(() =>
        targets.evaluateAll(
          (elements, tile) =>
            elements
              .filter((el) => {
                const paint = el.querySelector('[data-surface]')?.getBoundingClientRect();
                const cue = el.querySelector('[data-glint]')?.getBoundingClientRect();
                if (!paint || !cue) return true;
                const hit = document.elementFromPoint(cue.x + cue.width / 2, cue.y + cue.height / 2);
                const style = getComputedStyle(el);
                return (
                  !el.contains(hit) ||
                  Math.abs(paint.width - tile * Number(style.getPropertyValue('--object-width'))) > 1 ||
                  Math.abs(paint.height - tile * Number(style.getPropertyValue('--object-height'))) > 1
                );
              })
              .map((el) => {
                const cue = el.querySelector('[data-glint]')!.getBoundingClientRect();
                const hit = document.elementFromPoint(cue.x + cue.width / 2, cue.y + cue.height / 2);
                return [innerWidth, el.getAttribute('data-object'),hit?.closest('button')?.getAttribute('aria-label')];
              }),
          tileSize
        )
      )
      .toEqual([]);
    await capture(page, (level === 1 ? 'live-' : 'upstairs-') + width);
  };
  const targets = page.getByRole('group', { name: 'Office stations' }).locator('[data-display]');
  // Every station has an idle cue. Motion preferences keep the cue in place.
  const cues = targets.locator('[data-glint]');
  const boards = targets.and(page.locator(':not([data-display="chat"])'));
  await expect(boards).toHaveCount(9);
  await expect(cues).toHaveCount(await targets.count());
  await expect(cues.first()).toBeVisible();
  await expect(cues.first()).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(cues.first()).not.toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.move(0,0);
  await scheduled.evaluate((element) => element.blur());
  // A smaller page area should size the canvas even without a viewport resize.
  const fullHeight = (await camera.boundingBox())!.height;
  const inset = await page.addStyleTag({ content: '#main-content { max-height: 720px; }' });
  await expect.poll(async () => (await camera.boundingBox())!.height).toBeLessThan(fullHeight - 100);
  await inset.evaluate((node) => node.parentNode?.removeChild(node));
  for (const [width, height] of [
    [1440, 960],
    [1280, 720],
    [390, 844],
    [360, 640],
    [320, 568],
    [844, 390],
    [667, 375],
    [768, 1024],
  ])
    await checkFit(width, height, 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await approval.click();
  await expect(page.getByRole('region', { name:'Needs attention' })).toContainText('Release the brief');
  const opened = page.getByRole('region', { name: 'Needs attention' });
  await expect.poll(async () => (await opened.boundingBox())!.width).toBeGreaterThan(300);
  await expect(review).toBeInViewport();
  await expect(camera).toHaveAttribute('data-camera-zoom', '5.000');
  await capture(page, 'summary-approval');
  await button(page, 'Close office panel').click();
  await expect(camera).toHaveAttribute('data-camera-zoom','1.000');
  advanced = true;
  await expect(work).toContainText('Check images', { timeout: 12000 });
  await expect(work).not.toContainText('Verify sources');
  await expect(summary.getByRole('button', { name: /Mira and Nia/ })).toContainText('Daily briefing');
  await expect(running).toHaveCount(0);

  // Once zoomed, the display travels with the wall, including at the edge of the camera.
  await page.setViewportSize({ width: 1440, height: 960 });
  await expectOfficeFit(page, camera);
  const fitted = (await work.boundingBox())!;
  await camera.press('=');
  await camera.press('=');
  await camera.press('ArrowUp');
  await camera.press('ArrowUp');
  await expect.poll(async () => (await work.boundingBox())?.width).toBeGreaterThan(fitted.width);
  const zoomed = (await work.boundingBox())!;
  await capture(page, 'work-wall');
  await camera.press('ArrowRight');
  await expect.poll(async () => (await work.boundingBox())?.x).toBeLessThan(zoomed.x - 100);
  await camera.press('Home');
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await expect(page.getByText(/^My views/)).toBeHidden();
  await camera.press('PageUp');
  await expect(camera).toHaveAttribute('data-floor', 'map:level-2');
  for (const [width, height] of [
    [1440, 960],
    [1280, 720],
    [390, 844],
    [844, 390],
  ])
    await checkFit(width, height, 2);
  await scheduled.click();
  await expect(camera).toHaveAttribute('data-floor', 'map:level-2');
  await expect(next).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('region', { name: 'Up next' })).toContainText('Morning brief');
});

test('summary finds a moved board and opens the queue when a custom office omits a fixture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  const custom = structuredClone(layout);
  for (const map of custom.world.maps) {
    map.objects = map.objects.filter(({ id }: { id: string }) =>
      !['object:level-1-common-tasks', 'object:level-1-lounge-board', 'object:level-2-small-a-board'].includes(id)
    );
  }
  await open(page, '/workspace', custom);
  const camera = page.getByLabel('Office camera', { exact: true });
  const summary = page.getByRole('region', { name: 'Office summary' });
  await expect(camera).toHaveAttribute('data-floor', 'map:level-1');
  await expect(button(page, 'Running work')).toHaveCount(0);
  await button(summary, 'No active runs').click();
  await expect(camera).toHaveAttribute('data-floor', 'map:level-2');
  await expect(button(page, 'Running work')).toHaveAttribute('aria-expanded', 'true');
  await expect(button(page, 'Running work')).toBeInViewport();
  await summary.getByRole('button', { name: /Morning brief/ }).click();
  await expect(button(page, 'Up next')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Up next' })).toContainText('Morning brief');
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
});

test('agent and desk share live work, recent activity and a private chat on desktop and mobile', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  const staff = [
    { id: '000-office-e2e', name: 'Ivy', role: 'Executive director' },
    { id: 'concierge', name: 'Ben', role: 'Receptionist' },
  ];
  const sent: { message: string; current: string[]; recent: string[] }[] = [];
  await page.route(/\/executions(?:\?.*)?$/, (route) => route.fulfill({ json: { items: [
    { id: 'past', workflow_id: 'Proofread issue', status: 'completed', completed_at: '2026-08-01T02:00:00Z', metadata: {agent_ids: [staff[0].id]} },
    { id: 'other', workflow_id: 'Register guests', status: 'completed', metadata: {agent_ids: [staff[1].id]} },
  ] } }));
  const turns: { id: number; message: string; reply: string }[] = [];
  let reads = 0;
  await page.route('**/agents/000-office-e2e/chat', (route) => {
    if (route.request().method() === 'GET') {
      reads++;
      return route.fulfill({ json: { agent_id: staff[0].id, turns, has_more: false, uses_default_model: true } });
    }
    const payload = route.request().postDataJSON();
    sent.push(payload);
    const turn = {
      id: turns.length + 1,
      message: payload.message,
      reply: turns.length ? 'Then I will check the sources.' : 'I am reviewing the brief.',
    };
    turns.push(turn);
    return route.fulfill({ json: {agent_id: staff[0].id, ...turn} });
  });
  await page.route('**/agents/concierge/chat', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { agent_id: staff[1].id, turns: [], has_more: false } })
      : route.fulfill({ status: 503, json: {detail:'This agent needs a model.'} })
  );
  await open(page, '/workspace', layout, staff);
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect(camera).toHaveAttribute('data-camera-zoom','1.000');
  const rosterEntry = page.getByRole('region', { name: 'On this floor' })
    .getByRole('button', { name: /Ivy/ });
  await rosterEntry.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Ivy' })).toContainText('Release the brief');
  await page.keyboard.press('Escape');
  await expect(rosterEntry).toBeFocused();
  const desk = button(page, 'Work and chat with Ivy');
  // Use the assigned chair even when a travel fixture pins a different desk.
  const targetId = await desk.getAttribute('data-object');
  const chair = layout.world.maps[0].objects.find(
    (o: {id: string; runtime?: {targetObjectId?: string; role?: string}}) =>
      o.runtime?.role === 'workstation-seat' &&
      (o.id === targetId || o.runtime.targetObjectId === targetId)
  );
  // A shared executive desk gives its other occupant an interactive chair above Phaser.
  // Click the visible seat regardless of which layer owns the pointer.
  const area = (await camera.boundingBox())!;
  const seat = await tile(camera, chair.position.x + 1, chair.position.y + 0.45);
  await page.mouse.click(area.x + seat.x, area.y + seat.y);
  const ivy = page.getByRole('dialog', { name: 'Ivy' });
  await expect(ivy).toContainText('Release the brief');
  await expect(ivy.getByRole('link',{name:/Proofread issue/})).toHaveAttribute('href','/runs/past');
  await expect(ivy).not.toContainText('Register guests');
  await expect(ivy).toContainText('workspace default model');
  expect(sent).toHaveLength(0);
  await ivy.getByLabel('Message Ivy').fill('What are you doing?');
  await button(ivy,'Send message to Ivy').click();
  await expect(ivy).toContainText('I am reviewing the brief.');
  expect(sent[0].current.join(' ')).toContain('Release the brief');
  expect(sent[0].recent.join(' ')).toContain('Proofread issue');
  await capture(page,'agent-chat');
  await page.keyboard.press('Escape');
  await expect(ivy).toBeHidden();
  await button(page, 'Work and chat with Ben').press('Enter');
  const ben = page.getByRole('dialog', {name:'Ben'});
  await expect(ben).toContainText('Register guests');
  await expect(ben).not.toContainText('I am reviewing the brief.');
  await ben.getByLabel('Message Ben').fill('Hello');
  await button(ben,'Send message to Ben').click();
  await expect(ben.getByRole('alert')).toBeVisible();
  await expect(ben.getByLabel('Message Ben')).toHaveValue('Hello');
  await button(ben,'Close').click();
  await expect(button(page, 'Work and chat with Ben')).toBeFocused();
  // Leave the app document so any client state is gone before reopening the desk.
  await page.goto('about:blank');
  await page.setViewportSize({width:390,height:844});
  await page.goto('/workspace', { waitUntil: 'domcontentloaded' });
  await expect(desk).toBeVisible({timeout: 30000});
  await desk.locator('[data-glint]').click();
  await expect(ivy).toContainText('I am reviewing the brief.');
  await expect(ivy.getByLabel('Message Ivy')).toHaveValue('');
  await capture(page,'agent-chat-mobile');
  await ivy.getByLabel('Message Ivy').fill('What next?');
  await button(ivy,'Send message to Ivy').click();
  await expect.poll(()=>sent.length).toBe(2);
  await expect(ivy).toContainText('Then I will check the sources.');
  expect(reads).toBeGreaterThanOrEqual(2);
  expect(sent[1]).not.toHaveProperty('history');
  await expect(page.getByRole('region',{name:'Assistant chat'})).toHaveCount(0);
});

test('opening a pending run survives a workspace history update during navigation', async ({ page }) => {
  await dashboardData(page);
  const id = '000-office-e2e';
  const status = 'waiting_for_approval';
  const runId = 'desk-pending';
  await page.route('**/agents/000-office-e2e/chat*', route => route.fulfill({ json: {
    agent_id: id, has_more: false, uses_default_model: false,
    turns: [{
      id: 12, message: 'Review the draft', reply: 'Assigned to Robin.',
      execution_id: runId, execution_status: status,
    }],
  } }));
  await open(page, '/workspace', layout, [{ id, name: 'Robin', role: 'Writer' }]);
  await button(page, 'Work and chat with Robin').press('Enter');
  const link = page.getByRole('dialog', { name: 'Robin' }).getByRole('link', {
    name: 'View run · waiting for approval',
  });
  await expect(link).toBeVisible();
  // A canvas URL update can race the client transition. Keep the run response
  // pending until the outgoing workspace has made the same-URL history change.
  let updated!: () => void;
  const historyChanged = new Promise<void>(resolve => { updated = resolve; });
  await page.exposeFunction('workspaceUpdated', updated);
  await link.evaluate(element => {
    element.addEventListener('click', () => {
      setTimeout(() => {
        window.history.replaceState(null, '', location.href);
        (window as typeof window & { workspaceUpdated: () => void }).workspaceUpdated();
      }, 0);
    }, { once: true });
  });
  await page.route('**/runs/desk-pending*', async route => {
    await historyChanged;
    await route.continue();
  }, { times: 1 });
  await link.click();
  await expect(page).toHaveURL(url => url.pathname === '/runs/' + runId, { timeout: 15000 });
});

test('a desk assignment links the live office, saved chat and Runs', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  const id = '000-office-e2e';
  const requests: Record<string, unknown>[] = [];
  const label = 'Robin · Review the draft';
  const turn = {id: 9, execution_id:'desk-test', message:'Review the draft', reply:'Assigned to Robin.'};
  let started = false;
  const run = {
    id: turn.execution_id, status: 'running', trigger_type:'desk_task',
    metadata:{office_run_title:label, agent_ids:[id]}, created_at:new Date().toISOString(),
  };
  await page.route('**/api/main-agent/monitor', route =>
    route.fulfill({json:{active_profile:null,pending_approvals:[]}}));
  await page.route('**/agents/000-office-e2e/chat', route => route.fulfill({json:{
    agent_id:id, turns:started?[run.status==='completed'
      ? {...turn,reply:'Draft checked.',execution_status:run.status}
      : turn]:[], has_more:false, uses_default_model:false,
    task_unavailable_reason:null, task_tools:[{name:'Run command',requires_approval:true}],
    capability_source:'unverified',
  }}));
  await page.route('**/agents/000-office-e2e/tasks', route => {
    requests.push(route.request().postDataJSON());
    if(requests.length===1) return route.fulfill({status:503,json:{detail:'Temporary failure'}});
    started = true;
    return route.fulfill({status:202,json:{agent_id:id,...turn,status:'queued'}});
  });
  await page.route(/\/executions(?:\/active)?(?:\?.*)?$/, route =>
    route.fulfill({json:{items:started?[run]:[]}}));
  await page.route('**/executions/desk-test/events*', route=>route.fulfill({json:{items:[]}}));
  await mockCompletionStream(page, run.id);
  await open(page, '/workspace',layout,[{id,name:'Robin',role:'Writer'}]);
  const desk=button(page,'Work and chat with Robin');
  await desk.press('Enter');
  const dialog=page.getByRole('dialog',{name:'Robin'});
  await expect(dialog).toContainText('Model capabilities unverified');
  await expect(button(dialog,'Chat')).toHaveAttribute('aria-pressed','true');
  await button(dialog,'Assign task').click();
  await dialog.getByText('1 tool available for this run').click();
  await expect(dialog).toContainText('Run command · Approval required');
  await dialog.getByLabel('Task for Robin').fill(turn.message);
  await dialog.getByLabel('Task for Robin').press('Enter');
  expect(requests).toHaveLength(0);
  await capture(page,'desk-assign');
  await button(dialog,'Start run with Robin').click();
  await expect(dialog.getByRole('alert')).toContainText('Retry');
  await button(dialog,'Start run with Robin').click();
  await expect(dialog.getByRole('link',{name:/View run · running/})).toHaveAttribute('href','/runs/desk-test');
  expect(requests[1]).toEqual(requests[0]);
  expect(requests[1]).toEqual({message:turn.message, request_id:expect.any(String)});
  await expect(dialog.getByRole('link',{name:/Robin · Review the draft/})).toBeVisible();
  await capture(page,'desk-started');
  await page.keyboard.press('Escape');
  await expect(button(page,'Running work')).toContainText('Review the draft');
  await expect(page.locator('[data-summary="running"]')).toContainText('Robin is working on Review the draft');
  await page.setViewportSize({width:390,height:844});
  await desk.press('Enter');
  await expect(dialog.getByRole('link',{name:/View run/})).toHaveAttribute('href','/runs/desk-test');
  await capture(page,'desk-saved-mobile');
  const log = dialog.getByRole('log');
  await expect(log).toContainText('Assigned to Robin.');
  run.status = 'completed';
  await page.evaluate(() => window.dispatchEvent(new Event('finish-example')));
  await expect(log).toContainText('Draft checked.');
  await expect(log).not.toContainText('Assigned to Robin.');
  await expect(log.getByRole('link')).toHaveText('View run · completed');
  await page.keyboard.press('Escape');
  await desk.press('Enter');
  await expect(log).toContainText('Draft checked.');
  expect(requests).toHaveLength(2);
  await page.goto('/runs',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('link',{name:'View run details for '+label})).toHaveAttribute('href','/runs/desk-test',{timeout:30000});
});

test('a model availability change preserves saved work and the task draft', async ({page}) => {
  await dashboardData(page);
  let status = 'unavailable';
  let writes = 0;
  let checks = 0;
  await page.route('**/agents/000-office-e2e/chat*', route => {
    if (route.request().method() !== 'GET') writes++;
    const check = new URL(route.request().url()).searchParams.get('availability_only') === 'true';
    if (check) checks++;
    const reason = status === 'unavailable' ? 'This model isn’t offered by the signed-in Codex account.' : null;
    return route.fulfill({json:{
      agent_id: '000-office-e2e', model_name: 'desk-model', model_availability: status,
      capability_source: 'profile', unavailable_reason: reason, task_unavailable_reason: reason,
      task_tools: [], has_more: false,
      turns: check ? [] : [{id:1, message:'Earlier assignment', reply:'Assigned', execution_id:'keep-run'}],
    }});
  });
  await open(page, '/workspace');
  await button(page, 'Work and chat with Office tester').press('Enter');
  const dialog = page.getByRole('dialog', {name:'Office tester'});
  const recheck = button(dialog, 'Check model availability');
  await expect(dialog).toContainText('desk-model · Unavailable');
  await expect(dialog.getByRole('link',{name:'View models'})).toHaveAttribute('href','/models');
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await expect(button(dialog,'Assign task')).toHaveCount(0);
  expect(checks).toBe(0);
  status = 'available';
  await recheck.click();
  await expect(dialog).toContainText('desk-model · Available');
  await button(dialog,'Assign task').click();
  await dialog.getByRole('textbox').fill('Draft without submission');
  status = 'unavailable';
  await recheck.click();
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await expect(dialog.getByRole('link',{name:/View run/})).toHaveAttribute('href','/runs/keep-run');
  status = 'unverified';
  await recheck.click();
  await expect(dialog).toContainText('desk-model · Unverified');
  await expect(dialog.getByLabel('Task for Office tester')).toHaveValue('Draft without submission');
  expect(writes).toBe(0);
  expect(checks).toBe(3);
});

test('a non-chat agent shows activity and earlier saved turns without a composer', async ({page}) => {
  await dashboardData(page);
  let sends = 0;
  let reads = 0;
  await page.route('**/agents/000-office-e2e/chat*', (route) => {
    if (route.request().method() !== 'GET') sends++;
    if (++reads === 1) return route.fulfill({ status: 503, json: {detail:'Unavailable'} });
    const earlier = new URL(route.request().url()).searchParams.get('before') === '2';
    return route.fulfill({ json: {
      agent_id: '000-office-e2e',
      turns: [earlier ? { id: 1, message: 'First', reply: 'An earlier reply.' } : { id: 2, message: 'Last', reply: 'A saved reply.' }],
      has_more: !earlier,
      unavailable_reason: 'This agent creates embeddings for search and memory. It doesn’t take chat messages.',
    } });
  });
  await open(page, '/workspace');
  await button(page, 'Work and chat with Office tester').press('Enter');
  const dialog = page.getByRole('dialog', {name:'Office tester'});
  await expect(dialog).toContainText('Current work');
  await expect(dialog).toContainText('Couldn’t load this conversation.');
  await button(dialog, 'Retry').click();
  await expect(dialog).toContainText('This agent creates embeddings');
  await expect(dialog).toContainText('A saved reply.');
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await button(dialog, 'Show earlier messages').click();
  await expect(dialog.getByRole('log').locator('p')).toHaveText(['First', 'An earlier reply.', 'Last', 'A saved reply.']);
  await expect(button(dialog, 'Show earlier messages')).toHaveCount(0);
  expect(sends).toBe(0);
});

test('the executive desk opens Main Agent controls and the seated agent opens chat', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  const profile = { agent_id: '000-office-e2e', name: 'Office tester', enabled: true };
  await page.route('**/api/main-agent/monitor', (route) =>
    route.fulfill({ json: { active_profile: profile, pending_approvals: [] } })
  );
  await page.route('**/conversations/main-agent-profile', (route) =>
    route.fulfill({ json: profile })
  );
  await open(page, '/workspace');
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  const chat = page.getByRole('region', { name: 'Assistant chat' });
  await expect(chat).toHaveCount(0);
  await capture(page, 'executive-room');
  const stations = page.getByRole('group', { name: 'Office stations' });
  const desk = button(stations, 'Main Agent');
  await expect(desk).toHaveAttribute('data-object', 'object:level-1-executive-primary-desk');
  await expect(button(stations, 'Chat with the main agent')).toHaveCount(0);
  await expect(desk.locator('[data-glint]')).toBeVisible();
  const box = (await camera.boundingBox())!;
  const point = await tile(camera, 15, 19.8);
  await page.mouse.click(box.x + point.x, box.y + point.y);
  await expect(chat).toBeVisible();
  await expect(chat).toContainText(profile.name);
  await expect(button(chat, 'Turn voice off')).toHaveCount(0);
  await button(chat, 'Collapse assistant').click();
  await desk.press('Enter');
  const controls = page.getByRole('region', { name: 'Main Agent' });
  await expect(button(controls, 'Start voice')).toBeVisible();
  await expect(controls.getByRole('link', { name: 'Main Agent monitor' })).toBeVisible();
  await button(controls, 'Open voice and chat').click();
  await expect(chat).toBeVisible();
});

test('workspace fits the office, opens stations and keeps ordinary clicks clear', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dashboardData(page);
  await open(page, '/workspace');
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await expectOfficeFit(page, camera);
  const header = page.getByRole('banner');
  const sidebar = page.getByRole('complementary', { name: 'Workspace sidebar' });
  await expect(sidebar.getByRole('link', { name: 'Observatory', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(header.getByRole('button', { name: /Search/ })).toBeVisible();
  await button(header, 'Notifications').click();
  await expect(page.getByRole('dialog').getByText('Release the brief', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  const expanded = (await camera.boundingBox())!;
  await button(sidebar, 'Collapse sidebar').click();
  await expect.poll(async () => (await camera.boundingBox())!.x).toBeLessThan(expanded.x);
  await expectOfficeFit(page, camera);
  await button(sidebar, 'Expand sidebar').click();
  await expect.poll(async () => (await camera.boundingBox())!.x).toBe(expanded.x);
  await expectOfficeFit(page, camera);
  await button(page, 'Running work').click();
  await expect(page.getByRole('link', { name: 'All runs' })).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Up next').click();
  await expect(page.getByRole('link', { name: /Morning brief/ })).toHaveAttribute(
    'href',
    '/workflows/edition'
  );
  await page.keyboard.press('Escape');
  // Tap the painted furniture at known floor coordinates, independently of the hit targets.
  const tapObject = async (x: number, y: number) => {
    const box = (await camera.boundingBox())!;
    const point = await tile(camera, x, y);
    await page.mouse.click(box.x + point.x, box.y + point.y);
  };
  const stations = page.getByRole('group', { name: 'Office stations' });
  await expect(stations).not.toContainText(/Directory|Breaks|Runs/);
  await expect(stations.getByRole('link', { name: 'Runs from work area printer' })).toHaveAttribute('href', '/runs');
  await expect(button(page, 'Start voice')).toBeHidden();
  await tapObject(15, 18.6);
  const phone = page.getByRole('region', { name: 'Main Agent' });
  await expect(button(phone, 'Start voice')).toBeVisible();
  await expect(button(phone, 'Open voice and chat')).toBeVisible();
  await capture(page, 'desk-phone');
  await page.keyboard.press('Escape');
  await expect(button(stations, 'Main Agent')).toBeFocused();
  await tapObject(22.5, 1.53);
  await expect(button(page, 'Visit campus')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.move(700, 400);
  await expect(page.locator('[data-voice-companion]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Voice', exact: true })).toHaveCount(0);
  await capture(page, 'workspace-floor');
  await tapObject(1.44, 0.88);
  const directory = page.getByRole('region', { name: 'Receptionist', exact: true });
  // The old notice now behaves like other artwork. Close its inspector
  // before using whole-floor coordinates to click the receptionist.
  await expect(page.getByRole('region', { name: 'Selection details' })).toBeVisible();
  await expect(directory).toBeHidden();
  await button(page, 'Close selection').click();
  await camera.press('Home');
  await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
  await tapObject(3, 3.4);
  await expect(directory.getByText('Welcome to Open Agency!')).toBeVisible();
  await capture(page, 'directory');
  await page.keyboard.press('Escape');
  await expect(button(stations, 'Receptionist')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(directory.getByText('Welcome to Open Agency!')).toBeVisible();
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
  await camera.click({ position: await tile(camera, 5.5, 7.3) });
  await expect(page.getByRole('region', { name: 'Needs attention' })).toBeHidden();
  await expect(camera).toHaveAttribute('data-camera-mode', 'free');
  await expect(page.getByRole('region', { name: 'Selection details' })).toBeHidden();
  await expect(page.getByText(/^My views/)).toBeHidden();
  await camera.press('Home');
  await button(stations, 'Receptionist').getByText('Receptionist', { exact: true }).click();
  await expect(directory.getByText('Welcome to Open Agency!')).toBeVisible();
  await button(page, 'Browse').click();
  await expect(page.getByText(/^My views/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/^My views/)).toBeHidden();
  await expect(stations.getByRole('link', { name: 'Runs', exact: true })).toHaveAttribute('href', '/runs');
  await tapObject(7.66, 18.94);
  await expect(page).toHaveURL(/\/runs$/, { timeout: 30000 });
  await expect(page.getByRole('heading', { name: 'Runs', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Observatory' })).toHaveCount(0);
  await expect(camera).toHaveCount(0);
  await page.goto('/runs?view=observatory&floor=map%3Alevel-2');
  await expect(page).toHaveURL(/\/workspace\?floor=map%3Alevel-2$/);
  await expect(camera).toHaveAttribute('data-floor', 'map:level-2', { timeout: 30000 });
  await expect(button(page, 'Handoffs')).toBeVisible();
  await capture(page, 'workspace-upstairs');
  await button(stations, 'Office directory').click();
  const upstairs = page.getByRole('region', { name: 'Office directory', exact: true });
  await expect(upstairs).toBeVisible();
  await expect(upstairs.getByText('Welcome to Open Agency!')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await button(stations, 'Breaks').press('Enter');
  await expect(button(page, 'Browse agents')).toBeVisible();
  await expect(button(page, 'Visit campus')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await button(stations, 'Main Agent').click();
  await expect(button(phone, 'Start voice')).toBeVisible();
  await page.keyboard.press('Escape');
  await stations.getByRole('link', { name: 'Runs', exact: true }).click();
  await expect(page).toHaveURL(/\/runs$/, { timeout: 30000 });
});

test.describe('office touch navigation', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('tapping the receptionist welcomes visitors and opens the directory', async ({ page }) => {
    await dashboardData(page);
    await open(page, '/workspace');
    const camera = page.getByLabel('Office camera', { exact: true });
    await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
    await expect(button(page, 'Receptionist')).toHaveAttribute('data-hint', 'Receptionist');
    const nameplate = button(page, 'Receptionist').getByText('Receptionist', { exact: true });
    await expect(nameplate).toBeVisible();
    const bounds = (await camera.boundingBox())!;
    const label = (await nameplate.boundingBox())!;
    const counter = await tile(camera, 3, 5.625);
    expect(Math.abs(label.x + label.width / 2 - bounds.x - counter.x)).toBeLessThan(2);
    expect(label.y).toBeGreaterThanOrEqual(bounds.y + counter.y);
    const greeter = await tile(camera, 3, 3.4);
    await page.touchscreen.tap(bounds.x + greeter.x, bounds.y + greeter.y);
    const directory = page.getByRole('region', { name: 'Receptionist', exact: true });
    await expect(directory.getByText('Receptionist', { exact: true })).toBeVisible();
    await expect(directory.getByRole('navigation', { name: 'Receptionist' })).toBeVisible();
    await expect(directory.getByText('Welcome to Open Agency!')).toBeVisible();
    await capture(page, 'mobile-welcome');
    await button(directory, 'Close office panel').tap();
    await nameplate.tap();
    await expect(directory.getByText('Welcome to Open Agency!')).toBeVisible();
    await button(directory, 'Browse').tap();
    await expect(page.getByText(/^My views/)).toBeVisible();
  });
  test('double tap, board focus and pinch back to fit', async ({ page }) => {
    await dashboardData(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page, '/workspace');
    const camera = page.getByLabel('Office camera', { exact: true });
    await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
    const work = button(page, 'Running work');
    await expect(work).toBeVisible();
    const room = await tile(camera, 12.1, 5.6);
    await camera.tap({ position: room });
    await camera.tap({ position: room });
    await expect(camera).toHaveAttribute('data-camera-mode', 'room');
    await expect
      .poll(async () => Number(await camera.getAttribute('data-camera-zoom')))
      .toBeGreaterThan(1.5);
    await expect(
      page.getByRole('region', { name: 'Room details' })
    ).toHaveCount(0);
    await camera.press('Home');
    await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
    await work.tap();
    await expect(page.getByRole('link', { name: 'All runs' })).toBeVisible();
    await expect(camera).toHaveAttribute('data-camera-zoom', '5.000');
    await capture(page, 'mobile-work-focus');
    const pinch = await page.context().newCDPSession(page);
    for (const span of [150, 125, 100, 75, 50, 25, 10]) {
      await pinch.send('Input.dispatchTouchEvent', {
        type: span === 150 ? 'touchStart' : 'touchMove',
        touchPoints: [
          { x: 195 - span, y: 245, id: 1 },
          { x: 195 + span, y: 245, id: 2 },
        ],
      });
    }
    await pinch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await expect(camera).toHaveAttribute('data-camera-zoom', '1.000');
    await expect(page.getByRole('link', { name: 'All runs' })).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await button(page, 'Needs attention').tap();
    await expect(camera).toHaveAttribute('data-camera-zoom', '5.000');
    await expect(
      page.getByRole('link', { name: 'Review', exact: true })
    ).toBeVisible();
    const review = button(page, 'Needs attention');
    await expect.poll(async () => (await review.boundingBox())?.width ?? 0).toBeGreaterThan(110);
    await expect(review.getByText('Release the brief', { exact: true })).toBeVisible();
    await capture(page, 'mobile-review-focus');
  });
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
  await expectOfficeFit(page, camera);
  await expect(button(page, 'Running work')).toBeVisible({ timeout: 30000 });
  await capture(page, 'mobile-floor');
  await button(page, 'Open navigation menu').click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('link', { name: 'Observatory', exact: true })).toBeVisible();
  await expect(drawer.getByRole('link', { name: 'Runs', exact: true })).toBeVisible();
  await button(drawer, 'Close navigation menu').click();
  await expect(button(page, 'Open navigation menu')).toBeFocused();
  await button(page, 'Main Agent').click();
  await expect(button(page, 'Start voice')).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Breaks').click();
  await expect(button(page, 'Visit campus')).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Receptionist').click();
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
  const canvas = page
    .getByLabel('Observatory Phaser canvas')
    .locator('[aria-busy="false"] > canvas');
  await expect(canvas).toBeVisible({ timeout: 20000 });
  await button(page, 'Fit floor').click();
  await button(page, 'Multi-select').click();
  const tools = page.getByRole('group', { name: 'Furniture tools' });
  await expect(button(page, 'Multi-select')).toHaveAttribute('aria-pressed', 'true');
  await canvas.click({ position: await tile(canvas, 2.4, 6.3) });
  await expect(button(page, 'Multi-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(tools).toContainText('0 selected');
  await canvas.click({ position: await tile(canvas, 1.5, 7.5) });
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
  // The only staff entrance is the aisle to the right of the wide counter.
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
  await expect(
    page.getByLabel('Observatory Phaser canvas').locator('[aria-busy="false"] > canvas')
  ).toBeVisible({ timeout: 20000 });
  await plant.hover();
  await page.mouse.down();
  await plant.hover({ position: { x: 2, y: 2 } });
  const aisle = await tile(canvas, 5.4, 4.4);
  await canvas.hover({ position: aisle });
  await canvas.hover({ position: { ...aisle, x: aisle.x + 1 } });
  await expect(page.getByRole('status').filter({ hasText: 'walking aisle' })).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole('alert').filter({ hasText: 'walking aisle' })).toBeVisible();
  await expect(button(page, 'Undo')).toBeDisabled();
  await plant.hover();
  await page.mouse.down();
  await plant.hover({ position: { x: 2, y: 2 } });
  const occupied = await tile(canvas, 13.4, 4.4);
  await canvas.hover({ position: occupied });
  await canvas.hover({ position: { ...occupied, x: occupied.x + 1 } });
  await expect(page.getByRole('status').filter({ hasText: 'Aligned to (14, 4)' })).toBeVisible();
  await capture(page, 'placement-alignment');
  await page.mouse.up();
  await capture(page, 'drop');
  await expect(button(page, 'Undo')).toBeEnabled();
  await expect(page.getByText('14,4', { exact: true })).toBeVisible();
  await canvas.dragTo(canvas, {
    sourcePosition: await tile(canvas, 14.5, 4.4),
    targetPosition: await tile(canvas, 15.5, 4.4),
  });
  // Moving one column right also snaps the plant to the nearby row.
  await expect(page.getByText('15,3', { exact: true })).toBeVisible();
  await button(page, 'Undo').click();
  await canvas.click({ position: await tile(canvas, 14.5, 4.4) });
  await expect(page.getByText('14,4', { exact: true })).toBeVisible();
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
  await canvas.click({ position: await tile(canvas, 6.85, 7.4) });
  await expect(preview).toContainText('Blocked by');
  await expect(preview).toContainText('(6, 5)');
  await capture(page, 'door-guide0');
  await button(preview, 'This side only').click();
  await expect(checks).toContainText('2 alerts');
  // The unfinished door also leaves one isolated walkable tile behind the sofa.
  await checks.click();
  await expect(page.getByText(/Reception has an isolated walkable area/)).toBeVisible();
  await page.getByRole('button', { name: /Open the west wall of Common Work Area/ }).click();
  await expect(preview).toContainText('Move the door to (6, 5)');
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
  await dashboardData(page);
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
  await grid.locator('[data-outdoor-item="shelter@17,3"] image').first().click();
  await expect(grid).not.toHaveAttribute('viewBox', overview!);
  await expect(grid.locator('[data-selected] image')).toHaveAttribute('href', /\/pergola\.png$/);
  await grid.press('0');
  await expect(grid).toHaveAttribute('viewBox', overview!);
  await expect(grid.locator('[data-selected]')).toHaveCount(0);
});

test('edits garden tiles, follows an outdoor visit and restores the indoor camera', async ({
  page,
}) => {
  test.setTimeout(160000);
  // This trip needs a fresh, idle office. Live workflow failures or a user's
  // own pending approvals would correctly suppress the simulated invitation.
  await dashboardData(page);
  await page.route('**/conversations/main-agent-profile', (route) =>
    route.fulfill({ json: { name: 'Main Agent' } })
  );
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
  const object = (id: string) => canvas.locator('[data-outdoor-item="' + id + '"]');
  await object('games@20,11').locator('image').first().click();
  await expect(canvas.locator('[data-selected] image')).toHaveAttribute('href', /\/games\.png$/);
  await canvas.press('Home');
  await expect(canvas).toHaveAttribute('viewBox', before!);
  await expect(canvas.locator('[data-selected]')).toHaveCount(0);
  await object('games@20,11').locator('image').first().click();
  await button(view, 'Close facility').click();
  await expect(button(view, 'Reopen')).toBeVisible();
  await page.reload();
  await button(page, 'Receptionist').click({ timeout: 30000 });
  await button(page, 'Browse').click();
  await button(scene, 'Explore grounds').click({ timeout: 30000 });
  await object('games@20,11').locator('image').first().click();
  await button(view, 'Reopen').click();
  await expect(button(view, 'Close facility')).toBeVisible();
  await view.getByLabel('Outdoor grid').press('Escape');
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
  await object('cafeteria@3,11').press('Enter');
  await expect(view.getByText('cafeteria · Reserved', { exact: true })).toBeVisible();
  await expect(button(view, 'Close facility')).toHaveCount(0);
  await expect(canvas.locator('[data-in-use]')).toHaveCount(1);
  await expect(canvas.locator('svg[viewBox] image')).toHaveCount(2);
  // The outdoor view replaces the indoor inspector for the duration of the visit.
  await expect(view.getByText('Office tester · Lunch', { exact: true })).toBeVisible();
  await expect(view.getByText('Lunch guest · Lunch', { exact: true })).toBeVisible();
  await capture(page, 'garden-walk');
  await page.setViewportSize({ width: 390, height: 844 });
  await view.scrollIntoViewIfNeeded();
  await expectOfficeFit(page, canvas);
  await expect(button(view, 'Fit grounds')).toHaveCount(0);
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
