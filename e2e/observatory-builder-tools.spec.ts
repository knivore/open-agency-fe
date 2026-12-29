import { expect, test, type Page } from '@playwright/test';
import published from '../modules/observatory/layouts/publishedLayout.json' with { type: 'json' };

async function openBuilder(page: Page, clearOffice = false) {
  page.setDefaultTimeout(25000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const writes: string[] = [];
  const layout = structuredClone(published);
  const map = layout.world.maps[0];
  const reception = map.rooms[0];
  // Leave an unambiguous place for a multi-part setup without touching the deployed plan.
  map.objects = map.objects.filter((object) => object.roomId !== reception.id);
  if (clearOffice) {
    map.agents = [];
    map.objects = map.objects.filter((o) => o.roomId !== map.rooms[1].id);
  }
  await page.route('**/api/observatory/**', (route) => {
    if (route.request().method() !== 'GET') writes.push(route.request().url());
    return route.fulfill({ json: { layout, entries: [] } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login?callbackUrl=%2Fobservatory%2Fbuilder', {
    timeout: 120000,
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
  const stage = page
    .getByLabel('Observatory Phaser canvas')
    .locator('[aria-busy="false"] > canvas');
  await expect(stage).toBeVisible({ timeout: 140000 });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const panel = page.getByRole('region', { name: 'Builder panel' });
  const tray = page.getByRole('group', { name: 'Quick-access furniture' });
  const shot = async (name: string) => {
    if (process.env.OFFICE_SCREENSHOTS)
      await page.screenshot({
        path: process.env.OFFICE_SCREENSHOTS + '/' + name + '.png',
      });
  };
  await expect(button('Setup library')).toBeVisible();
  const point = async (x: number, y: number) => {
    const box = await stage.boundingBox();
    if (!box) throw Error('No canvas');
    const h = map.size.height + 64 / layout.world.grid.tileSize;
    const unit = Math.min(box.width / map.size.width, box.height / h);
    return {
      x: box.x + box.width / 2 + (x + 0.5 - map.size.width / 2) * unit,
      y: box.y + box.height / 2 + (y + 0.5 - h / 2) * unit,
    };
  };
  return { point, stage, layout, map, reception, button, shot, panel, tray, writes, errors };
}

test('builder tools share a canvas and a local tray without publishing', async ({ page }) => {
  test.setTimeout(240000);
  const { stage, layout, map, reception, button, shot, panel, tray, writes, errors } =
    await openBuilder(page);
  await shot('select');
  await button('Build').click();
  await button(published.world.maps[0].rooms[0].name).click();
  await expect(button('Door tool')).toBeVisible();
  await shot('build');
  await button('Furnish').click();
  await expect(tray).toHaveCount(0);
  await expect(button('Pin Maple task desk')).toBeVisible();
  await button('Pin Maple task desk').click();
  await expect(tray.getByRole('button')).toHaveCount(7);
  await expect(tray.getByRole('button').first()).toHaveAccessibleName('Place Maple task desk');
  await expect(page.getByRole('group', { name: 'Camera controls' })).toBeInViewport();
  await expect(page.getByRole('heading', { name: 'Observatory Builder' })).toBeInViewport();
  await shot('furnish');

  await tray.getByRole('button').first().click();
  await expect(button('Cancel · Esc')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button('Cancel · Esc')).toHaveCount(0);
  await button('Pin Visitor sign-in table').click();
  await tray.getByRole('button', { name: 'Place Visitor sign-in table' }).click();
  await button('Fit floor').click();
  const box = await stage.boundingBox();
  if (!box) throw Error('Canvas not ready');
  const height = map.size.height + 64 / layout.world.grid.tileSize;
  const scale = Math.min(box.width / map.size.width, box.height / height);
  await stage.click({
    position: {
      x: box.width / 2 + (reception.bounds.x + 2.5 - map.size.width / 2) * scale,
      y: box.height / 2 + (reception.bounds.y + 3.5 - height / 2) * scale,
    },
  });
  await expect(button('Undo')).toBeEnabled();
  await expect(button('Cancel · Esc')).toHaveCount(0);
  await expect(panel.getByText('Fine position')).toBeVisible();
  await shot('placed');
  await panel.getByText('Replace setup', { exact: true }).click();
  await button('Replace with Reception phone desk').click();
  await expect(panel.getByText('Replaced setup with Reception phone desk.')).toBeVisible();
  await button('Undo').click();
  // Restoring the previous slot order also verifies unpinning.
  await button('Furnish').click();
  await button('Pin Visitor sign-in table').click();
  await button('Undo').click();
  await expect(button('Redo')).toBeEnabled();
  await button('Collapse panel').click();
  await expect(panel).toBeHidden();
  await expect(stage).toBeVisible();
  await shot('collapse');
  await button('Design').click();
  await expect(panel).toBeVisible();
  await shot('design');
  await button('Redesign floor').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await button('Close library').click();
  await button('Test').click();
  await expect(button('Run office walkthrough')).toBeVisible();
  await shot('test');
  await button('Run office walkthrough').click();
  await expect(button('Stop walkthrough')).toBeVisible();
  await button('Stop walkthrough').click();
  await expect(button('Run office walkthrough')).toBeVisible();
  await button('Version history').click();
  await expect(button('History')).toHaveAttribute('aria-pressed', 'true');
  await button('Close library').click();
  await button('Publish').click();
  await expect(button('Deploy')).toBeVisible();
  await expect(button('Undo')).toBeDisabled();
  await page.reload();
  await expect(stage).toBeVisible({ timeout: 60000 });
  await expect(tray.getByRole('button').first()).toHaveAccessibleName('Place Maple task desk');
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Furnish').click();
  await expect(button('Room templates')).toBeAttached();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await expect(page.getByRole('group', { name: 'Camera controls' })).toBeInViewport();
  await shot('mobile');
  const controls = await page.getByRole('group', { name: 'Camera controls' }).boundingBox();
  const slots = await tray.boundingBox();
  expect(controls && slots && controls.y + controls.height <= slots.y).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await button('Quick tray').click();
  await expect(tray).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('drags a measured row, moves and duplicates it as a unit, then restores the empty room', async ({
  page,
}) => {
  const { point, button, shot, panel, writes, errors } = await openBuilder(page, true);
  await button('Furnish').click();
  await button('Place Visitor sign-in table').click();
  await button('Fit floor').click();
  const move = async (x: number, y: number) => {
    const at = await point(x, y);
    await page.mouse.move(at.x, at.y, { steps: 6 });
  };
  await move(9, 5);
  await page.mouse.down();
  await move(15, 5);
  const guide = page.locator('svg[data-clearance="clear"]');
  await expect(guide.locator('text')).toHaveCount(3);
  await expect(guide.locator('circle').first()).toBeAttached();
  await shot('row');
  await page.mouse.up();
  await expect(panel.getByText(/4 selected · 16 parts/)).toBeVisible();
  await button('Arrange').click();
  await expect(button('Space horizontally')).toBeVisible();
  await shot('arrange');
  await button('Close arrangement tools').click();
  await button('Snap to edges').click();
  await move(13, 5);
  await page.mouse.down();
  await move(14, 6);
  await expect(guide.locator('rect[stroke-width="2"]')).toHaveCount(4);
  await page.mouse.up();
  await button('Duplicate on canvas').click();
  await expect(panel.getByText(/4 selected · 16 parts/)).toBeVisible();
  for (let i = 0; i < 3; i++) await button('Undo').click();
  await expect(button('Undo')).toBeDisabled();
  await button('Furnish').click();
  await button('Place Maple task desk').click();
  await button('Repeat placement').click();
  await button('Increase gap').click();
  await move(9, 6);
  const first = await point(9, 6);
  await page.mouse.click(first.x, first.y);
  await move(16, 6);
  await expect(guide.locator('text').first()).toHaveText('2');
  await expect(panel).not.toContainText('Keep the doorway and landing clear');
  await shot('tapped');
  const last = await point(16, 6);
  await page.mouse.click(last.x, last.y);
  await expect(panel.getByText(/\d+ selected · \d+ parts/)).toBeVisible();
  await button('Undo').click();
  await expect(button('Undo')).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Quick tray').click();
  await page
    .getByRole('group', { name: 'Quick-access furniture' })
    .getByRole('button')
    .first()
    .click();
  await button('Repeat placement').click();
  await expect(button('Decrease gap')).toBeInViewport();
  await shot('mobile-row');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(button('Undo')).toBeDisabled();
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('builder aligns mixed positions, evens out gaps and rejects an overlapping edit', async ({
  page,
}) => {
  const { point, button, tray, panel, shot, writes, errors } = await openBuilder(page, true);
  const tap = async (x: number, y: number) => {
    const at = await point(x, y);
    await page.mouse.click(at.x, at.y);
  };
  await button('Quick tray').click();
  await button('Fit floor').click();
  for (const [x, y] of [
    [9, 4],
    [11, 6],
    [15, 4],
  ]) {
    await tray.getByRole('button', { name: 'Place Visitor sign-in table' }).click();
    if (x === 9) await button('Snap to edges').click();
    await tap(x, y);
    await expect(panel.getByText('Replace setup', { exact: true })).toBeVisible();
  }
  await button('Multi-select').click();
  await tap(9, 5);
  await tap(11, 7);
  await expect(panel.getByText(/3 selected · 12 parts/)).toBeVisible();
  const labels = page.getByLabel('Observatory Phaser canvas').locator('svg text');
  await expect(labels).toHaveText(['1', '3']);
  await button('Arrange').click();
  await button('Align top edges').click();
  await button('Space horizontally').click();
  await expect(labels).toHaveText(['2', '2']);
  await shot('even');
  await button('Align left edges').click();
  await expect(panel.getByRole('alert').first()).toBeVisible();
  await expect(labels).toHaveText(['2', '2']);
  for (let i = 0; i < 5; i++) await button('Undo').click();
  await expect(button('Undo')).toBeDisabled();
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});

test('builder drops a palette asset on the exact wall tile shown in its preview', async ({
  page,
}) => {
  const { point, button, panel, errors, writes } = await openBuilder(page, true);
  await button('Furnish').click();
  await page.getByRole('tab', { name: 'Assets' }).click();
  await button('Fit floor').click();
  await page.getByPlaceholder(/Search desks/).fill('Small Office Plant');
  const plant = page
    .locator('[data-group-id] button[draggable=true]')
    .filter({ hasText: /small office plant/i })
    .first();
  await plant.hover();
  await page.mouse.down();
  await plant.hover({ position: { x: 2, y: 2 } });
  const at = await point(9, 5);
  await page.mouse.move(at.x, at.y, { steps: 5 });
  await page.mouse.move(at.x + 1, at.y);
  const preview = page
    .getByRole('status')
    .filter({ hasText: /Aligned to|Clear at/ })
    .first();
  await expect(preview).toContainText('Aligned to (8, 5)');
  await page.mouse.up();
  await expect(panel.getByText('8,5', { exact: true })).toBeVisible();
  await button('Undo').click();
  await expect(button('Undo')).toBeDisabled();
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});
