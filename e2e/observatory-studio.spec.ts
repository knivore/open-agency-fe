import { expect, test } from '@playwright/test';
import published from '../modules/observatory/layouts/publishedLayout.json' with { type: 'json' };
test('playtests and repairs a local building, saves a design and restores history without publishing', async ({
  page,
}) => {
  test.setTimeout(260000);
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const layout = structuredClone(published);
  const parts = layout.world.maps[0].objects;
  const index = parts.findIndex((p) => p.runtime?.role === 'surface-trim');
  expect(index).toBeGreaterThanOrEqual(0);
  parts.splice(index, 1);
  let writes = 0;
  await page.route('**/api/observatory/published-layout', (route) => {
    if (route.request().method() !== 'GET') writes++;
    return route.fulfill({ json: { layout } });
  });
  await page.route('**/agents', (route) => route.fulfill({ json: { items: [] } }));
  await page.goto('/login?callbackUrl=%2Fobservatory%2Fbuilder', { timeout: 120000 });
  if (new URL(page.url()).pathname === '/login') {
    await page
      .getByLabel('Email')
      .fill(process.env.E2E_DEV_AUTH_EMAIL ?? process.env.DEV_AUTH_EMAIL ?? 'dev@example.com');
    await page
      .getByLabel('Password')
      .fill(process.env.E2E_DEV_AUTH_PASSWORD ?? process.env.DEV_AUTH_PASSWORD ?? 'change-me');
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  await expect(page.getByLabel('Observatory Phaser canvas').locator('canvas')).toBeVisible({
    timeout: 145000,
  });
  const dialog = page.getByRole('dialog');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const capture = async (name: string) => {
    // SVG image requests are asynchronous, especially on a cold asset pack.
    // Verify that the preview can actually paint every referenced sprite.
    const artwork = await dialog
      .locator('svg image')
      .evaluateAll((nodes) => [
        ...new Set(nodes.map((n) => n.getAttribute('href')).filter((v): v is string => !!v)),
      ]);
    expect(artwork.length).toBeGreaterThan(0);
    await page.evaluate(async (urls) => {
      await Promise.all(
        urls.map(async (uri) => {
          const sprite = new Image();
          sprite.src = uri;
          await sprite.decode();
        })
      );
    }, artwork);
    await dialog.evaluate((el) => {
      el.scrollTop = 0;
    });
    if (process.env.OFFICE_SCREENSHOTS)
      await dialog.screenshot({ path: process.env.OFFICE_SCREENSHOTS + '/' + name + '.png' });
  };
  async function open() {
    await button('Setup library').click();
    await button('Building studio').click();
    await expect(button('Playtest')).toBeVisible({ timeout: 30000 });
  }
  await open();
  const trim = dialog.getByRole('button', { name: /Desk front is missing/ }).first();
  await trim.click();
  await button('Preview repair').click();
  await expect(button('Apply to draft')).toBeEnabled();
  await capture('repair');
  await button('Discard').click();
  await button('History').click();
  await dialog.getByLabel('Checkpoint name').fill('Original');
  await button('Save checkpoint').click();
  await button('Compare').click();
  await expect(button('Restore entire draft')).toBeEnabled();
  await button('Rooms').click();
  await dialog.getByLabel('Room on this floor').selectOption({
    label: layout.world.maps[0].rooms.find((r) => r.id === parts[0].roomId)!.name,
  });
  await dialog.getByLabel('Template name').fill('Team suite');
  await button('Save room').click();
  await expect(dialog.getByLabel('Saved room')).toBeVisible();
  await button('Designer').click();
  await dialog.getByLabel('Find artwork').fill('chair');
  await expect(button('Add part')).toBeEnabled();
  await button('Add part').click();
  await dialog.getByLabel('Interaction role').selectOption('meeting-seat');
  await dialog.getByLabel('Pixel X').fill('-6');
  await dialog.getByLabel('Tile X').fill('3');
  await expect(dialog.getByLabel('Pixel X')).toHaveValue('-6');
  await button('Remove part').click();
  await button('Play preview').click();
  await button('Step').click();
  await capture('designer');
  await dialog.getByLabel('New setup name').fill('Studio copy');
  await button('Save as new setup').click();
  await expect(dialog.getByRole('heading', { name: 'Studio copy' })).toBeVisible();
  await button('Building studio').click();
  await button('Workday').click();
  await button('Run simulation').click();
  await expect(dialog.getByText('30 / 30', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Schedule', { exact: true })).toHaveValue('shift');
  const heat = dialog.getByLabel('Heatmap', { exact: true });
  await expect(heat).toHaveValue('movement');
  const review = dialog.getByRole('region', { name: 'Building recommendations' });
  await expect(review).toContainText(/\d+ tile entries/);
  await heat.selectOption('queues');
  await expect(dialog).toContainText('Tiles delaying entry');
  await heat.selectOption('traffic');
  await expect(dialog).toContainText('Occupied ticks per tile');
  await heat.selectOption('movement');
  await review.getByText('Furniture use by destination').click();
  await expect(review).toContainText('redirected');
  await button('Next sample').click();
  await capture('day');
  const download = page.waitForEvent('download');
  await button('Export routes').click();
  expect((await download).suggestedFilename()).toBe('observatory-day.json');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(2);
  await capture('phone');
  await dialog.getByLabel('Schedule', { exact: true }).selectOption('custom');
  await expect(dialog.getByText('Run again to use the new settings.')).toBeVisible();
  await dialog.getByLabel('Rounds', { exact: true }).fill('1');
  await button('Run simulation').click();
  await expect(dialog.getByText('30 / 30', { exact: true })).toBeVisible();
  await expect(dialog).toContainText('Tick 0 of');
  await page.setViewportSize({ width: 1440, height: 960 });
  await button('Playtest').click();
  await trim.click();
  await button('Preview repair').click();
  await button('Apply to draft').click();
  await expect(button('Undo')).toBeEnabled();
  await open();
  await expect(trim).toHaveCount(0);
  await button('History').click();
  await button('Compare').click();
  await expect(dialog.getByText(/1 removed/)).toBeVisible();
  await button('Restore entire draft').click();
  await button('Undo').click();
  await open();
  await expect(trim).toHaveCount(0);
  await button('Close library').click();
  await button('Redo').click();
  await open();
  await expect(trim).toBeVisible();
  await dialog.getByLabel('Level', { exact: true }).selectOption({ index: 1 });
  await button('Show on canvas').click();
  await expect(dialog).toHaveCount(0);
  await open();
  await expect(dialog.getByLabel('Level', { exact: true })).toHaveValue(layout.world.maps[1].id);
  expect(writes).toBe(0);
  expect(errors).toEqual([]);
});
