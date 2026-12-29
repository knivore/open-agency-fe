import { expect, test } from '@playwright/test';
import published from '../modules/observatory/layouts/publishedLayout.json' with { type: 'json' };

test('builder tools share a canvas and a local tray without publishing', async ({
  page,
}) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(25000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const writes: string[] = [];
  const layout = structuredClone(published);
  const map = layout.world.maps[0];
  const reception = map.rooms[0];
  // Leave an unambiguous place for a multi-part setup without touching the deployed plan.
  map.objects = map.objects.filter((object) => object.roomId !== reception.id);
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
      .fill(
        process.env.E2E_DEV_AUTH_EMAIL ??
          process.env.DEV_AUTH_EMAIL ??
          'dev@example.com'
      );
    await page
      .getByLabel('Password')
      .fill(
        process.env.E2E_DEV_AUTH_PASSWORD ??
          process.env.DEV_AUTH_PASSWORD ??
          'change-me'
      );
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  const stage = page
    .getByLabel('Observatory Phaser canvas')
    .locator('[aria-busy="false"] > canvas');
  await expect(stage).toBeVisible({ timeout: 140000 });
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  const panel = page.getByRole('region', { name: 'Builder panel' });
  const tray = page.getByRole('group', { name: 'Quick-access furniture' });
  const shot = async (name: string) => {
    if (process.env.OFFICE_SCREENSHOTS)
      await page.screenshot({
        path: process.env.OFFICE_SCREENSHOTS + '/' + name + '.png',
      });
  };
  await expect(button('Setup library')).toBeVisible();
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
  await expect(tray.getByRole('button').first()).toHaveAccessibleName(
    'Place Maple task desk'
  );
  await expect(
    page.getByRole('group', { name: 'Camera controls' })
  ).toBeInViewport();
  await expect(
    page.getByRole('heading', { name: 'Observatory Builder' })
  ).toBeInViewport();
  await shot('furnish');

  await tray.getByRole('button').first().click();
  await expect(button('Cancel · Esc')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button('Cancel · Esc')).toHaveCount(0);
  await button('Pin Visitor sign-in table').click();
  await tray
    .getByRole('button', { name: 'Place Visitor sign-in table' })
    .click();
  await button('Fit floor').click();
  const box = await stage.boundingBox();
  if (!box) throw Error('Canvas not ready');
  const height = map.size.height + 64 / layout.world.grid.tileSize;
  const scale = Math.min(box.width / map.size.width, box.height / height);
  await stage.click({
    position: {
      x:
        box.width / 2 + (reception.bounds.x + 2.5 - map.size.width / 2) * scale,
      y: box.height / 2 + (reception.bounds.y + 3.5 - height / 2) * scale,
    },
  });
  await expect(button('Undo')).toBeEnabled();
  await expect(button('Cancel · Esc')).toHaveCount(0);
  await expect(panel.getByText('Fine position')).toBeVisible();
  await shot('placed');
  await panel.getByText('Replace setup', { exact: true }).click();
  await button('Replace with Reception phone desk').click();
  await expect(
    panel.getByText('Replaced setup with Reception phone desk.')
  ).toBeVisible();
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
  await expect(tray.getByRole('button').first()).toHaveAccessibleName(
    'Place Maple task desk'
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Furnish').click();
  await expect(button('Room templates')).toBeAttached();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await expect(
    page.getByRole('group', { name: 'Camera controls' })
  ).toBeInViewport();
  await shot('mobile');
  const controls = await page
    .getByRole('group', { name: 'Camera controls' })
    .boundingBox();
  const slots = await tray.boundingBox();
  expect(
    controls && slots && controls.y + controls.height <= slots.y
  ).toBeTruthy();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390);
  await button('Quick tray').click();
  await expect(tray).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
