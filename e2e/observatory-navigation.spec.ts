import { expect, test, type Page } from '@playwright/test';
import { historyTypes } from '../modules/observatory/live/history';

test.skip(process.env.OBSERVATORY_LIVE !== '1', 'Requires a live backend and seeded dev account');
test.setTimeout(300000);

async function open(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'agency:user-preferences:v1',
      JSON.stringify({ interfaceMode: 'advanced' })
    );
  });
  await page.goto('/login?callbackUrl=%2Fworkspace', { waitUntil: 'networkidle' });
  if (new URL(page.url()).pathname === '/login') {
    await page
      .getByLabel('Email')
      .fill(process.env.E2E_DEV_AUTH_EMAIL ?? process.env.DEV_AUTH_EMAIL ?? 'dev@example.com');
    await page
      .getByLabel('Password')
      .fill(process.env.E2E_DEV_AUTH_PASSWORD ?? process.env.DEV_AUTH_PASSWORD ?? 'change-me');
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  await expect(page).toHaveURL(/\/workspace$/, { timeout: 45000 });
}

async function canvas(page: Page) {
  const camera = page.getByLabel('Office camera', { exact: true });
  await expect(camera.locator('canvas')).toBeVisible({ timeout: 90000 });
  await expect(page.locator('nextjs-portal [data-nextjs-dialog-overlay]')).toHaveCount(0);
  await expect(page).toHaveTitle(/\S/);
  return camera;
}

async function capture(page: Page, name: string) {
  if (process.env.OFFICE_SCREENSHOTS) {
    await page.screenshot({ path: process.env.OFFICE_SCREENSHOTS + '/' + name + '.png' });
  }
}

for (const width of [1440, 390]) {
  test('live Workspace navigation and run replay at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(90000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message.slice(0, 140)));
    page.on('console', (entry) => {
      if (entry.type() === 'error') errors.push(entry.text().slice(0, 140));
    });
    const read = (path: string) =>
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname.endsWith(path) && response.request().method() === 'GET',
        { timeout: 120000 }
      );
    const [responses] = await Promise.all([
      Promise.all(
        ['/agents', '/executions', '/executions/active', '/workflows', '/main-agent/monitor'].map(
          read
        )
      ),
      open(page),
    ]);
    const camera = await canvas(page);
    for (const response of responses)
      expect(response.ok(), new URL(response.url()).pathname).toBe(true);
    // The monitor can exceed Chromium's response-body cache. Read it via the
    // signed-in browser context, without intercepting or replacing the app's requests.
    const [agents, history, active, workflows, monitor] = await Promise.all(
      responses.map(async (r) => {
        const snapshot = await page.request.get(r.url());
        expect(snapshot.ok()).toBe(true);
        return snapshot.json();
      })
    );
    const runs: { id: string; status: string }[] = history.items;
    const finished = runs.filter((run) =>
      ['completed', 'failed', 'cancelled'].includes(run.status)
    );
    console.log('Live counts', {
      agents: agents.items.length,
      workflows: workflows.items.length,
      runs: runs.length,
      finished: finished.length,
      active: active.items.length,
      reviews: monitor.pending_approvals?.length,
      errors,
    });
    expect(agents.items.length).toBeGreaterThan(0);
    const agent = agents.items.find(
      (a: { id: string; name: string; enabled?: boolean }) => a.enabled !== false && a.id && a.name
    );
    // The active main profile may have a different display name from its catalog entry.
    const profile = monitor.active_profile;
    const displayName = profile?.enabled !== false && profile?.agent_id === agent.id
      ? profile.name ?? agent.name
      : agent.name;
    const details = page.getByRole('region', { name: 'Selection details' });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    if (!active.items.length) {
      // The wall has a shorter painted counter on phones. Check the complete
      // accessible readout rather than concatenating both variants of the sign.
      await expect(button('Running work')).toHaveAccessibleDescription(/^0 running\b/);
      const pending = monitor.pending_approvals.filter(
        (a: { status: string }) => a.status === 'pending'
      );
      if (pending.length) {
        await expect(button('Needs attention')).toHaveAccessibleDescription(
          new RegExp('^' + pending.length + ' approval')
        );
      }
    }
    const focus = 'person:' + agent.id;
    await page.goto('/runs?view=observatory&status=failed&focus=' + encodeURIComponent(focus));
    await canvas(page);
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/workspace' &&
        url.searchParams.get('focus') === focus &&
        !url.searchParams.has('status')
    );
    await expect(details.getByRole('heading').first()).toHaveText(displayName);
    await expect(camera).toHaveAttribute('data-camera-mode', 'agent');
    await button('Show staff record for ' + displayName).click();
    await expect(details.getByText(/Movement history/)).toBeVisible();
    await button('Back to activity').click();
    await expect(button('Pause follow')).toBeVisible();
    await expect(page.locator('[data-inspector]')).toHaveCount(1);
    if (width === 390) {
      const sheet = page.locator('[data-inspector]');
      await expect.poll(async () => (await sheet.boundingBox())!.y).toBeGreaterThan(200);
      await expect.poll(async () => (await camera.boundingBox())!.height).toBeLessThan(450);
    }
    const floor = await camera.getAttribute('data-floor');
    // This is an idle visitor in the client simulation. No execution is dispatched.
    if (width === 1440 && !active.items.length && (await button('Visit Level 2').isVisible())) {
      await button('Visit Level 2').click();
      await expect(details).toContainText('Visiting', { timeout: 50000 });
      await expect(camera).not.toHaveAttribute('data-floor', floor!);
      await expect(camera).toHaveAttribute('data-camera-mode', 'agent');
      await expect(details.getByRole('heading').first()).toHaveText(displayName);
      await capture(page, 'visitor-' + width);
      await expect(camera).toHaveAttribute('data-floor', floor!, { timeout: 65000 });
      await expect(button('Visit Level 2')).toBeVisible({ timeout: 45000 });
      await expect(camera).toHaveAttribute('data-camera-mode', 'agent');
      console.log('Observed live roster visit to level 2 and return to desk');
    }
    await button('Pause follow').click();
    await expect(camera).toHaveAttribute('data-camera-mode', 'free');
    const zoom = await camera.getAttribute('data-camera-zoom');
    await page.goto('/runs');
    await expect(page).toHaveURL(/\/runs$/);
    await page.goto('/workspace');
    await canvas(page);
    await expect(details.getByRole('heading').first()).toHaveText(displayName);
    await expect(camera).toHaveAttribute('data-floor', floor!);
    await expect(camera).toHaveAttribute('data-camera-mode', 'free');
    await expect(camera).toHaveAttribute('data-camera-zoom', zoom!);
    await button('Follow agent').click();
    await expect(camera).toHaveAttribute('data-camera-mode', 'agent');
    await capture(page, 'follow-' + width);
    await page.goto('/observatory');
    await canvas(page);
    await expect(details.getByRole('heading').first()).toHaveText(displayName);
    await expect(camera).toHaveAttribute('data-camera-mode', 'agent');
    await button('Close selection').click();
    await expect(details).toBeHidden();
    await page.reload();
    await canvas(page);
    await expect(details).toBeHidden();
    await expect(camera).toHaveAttribute('data-camera-mode', 'floor');

    const base = responses[1].url().split('?')[0];
    let target;
    for (const run of [...finished.slice(8), ...finished.slice(0, 8)].slice(0, 12)) {
      const response = await page.request.get(base + '/' + encodeURIComponent(run.id) + '/events', {
        params: new URLSearchParams([
          ['after_sequence', '0'],
          ...historyTypes.map((type): [string, string] => ['event_type', type]),
        ]),
      });
      expect(response.ok()).toBe(true);
      const events = (await response.json()).items;
      if (
        events.filter((e: { event_type: string }) => historyTypes.includes(e.event_type)).length >=
        2
      ) {
        target = run;
        break;
      }
    }
    console.log('Replay outside the recent list', !!target && finished.indexOf(target) >= 8);
    expect(
      target,
      'This live check needs a finished run with at least two public milestones'
    ).toBeDefined();
    const runPath = '/runs/' + encodeURIComponent(target!.id);
    await page.goto(runPath, { waitUntil: 'domcontentloaded' });
    const link = page.getByRole('link', { name: 'View replay in workspace' });
    await expect(link).toBeVisible();
    await link.click();
    await canvas(page);
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/workspace' && url.searchParams.get('focus') === 'run:' + target!.id
    );
    await expect(details).toContainText(target!.status);
    await expect(details.getByRole('link', { name: 'View run' })).toHaveAttribute('href', runPath);
    await button('Replay activity').click();
    const replay = page.getByRole('region', { name: 'Activity replay' });
    await expect(replay).toContainText('1 of');
    await button('Next event').click();
    await expect(replay).toContainText('2 of');
    if (width === 390) {
      const sheet = page.locator('[data-inspector]');
      await expect.poll(async () => (await sheet.boundingBox())!.y).toBeGreaterThan(200);
      await expect(button('Exit replay')).toBeInViewport();
    }
    await capture(page, 'replay-' + width);
    await button('Exit replay').click();
    await details.getByRole('link', { name: 'View run' }).click();
    await expect(page).toHaveURL((url) => url.pathname === runPath);
    await expect(link).toBeVisible();
    await page.goBack();
    await canvas(page);
    await expect(button('Replay activity')).toBeVisible();
    await page.goto('/runs?view=office&floor=' + encodeURIComponent(floor!));
    await canvas(page);
    await expect(camera).toHaveAttribute('data-floor', floor!);
    await expect(details).toBeHidden();
    expect(errors).toEqual([]);
  });
}
