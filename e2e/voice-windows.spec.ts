import { signInTo } from './support/session';
import { expect, test } from '@playwright/test';

test('Voice keeps interactive workspace pages mounted across focus, tiling and mobile layout', async ({
  page,
}) => {
  await signInTo(page, '/assistant');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const dock = page.getByRole('group', { name: 'Page windows' });
  const open = async (name: string) => {
    if (!(await dock.isVisible()))
      await page.locator('summary[aria-label="Voice options"]').click();
    await button('Open a page').click();
    await page
      .getByRole('dialog', { name: 'Open a page' })
      .getByRole('button', { name, exact: true })
      .click();
  };
  await open('Observatory');
  await expect(
    page.frameLocator('iframe[title="Observatory"]').getByRole('main').first()
  ).toBeVisible({ timeout: 60000 });
  await open('Workflows');
  const workflows = page.frameLocator('iframe[title="Workflows"]');
  const search = workflows.getByPlaceholder('Search workflows');
  await search.fill('test query');
  await expect(workflows.locator('[data-voice-phase]')).toHaveCount(0);
  await button('Minimize Workflows').click();
  await dock.getByRole('button', { name: 'Workflows' }).click();
  await expect(search).toHaveValue('test query');
  await button('Tile windows').click();
  const active = page.getByRole('dialog', { name: 'Workflows', exact: true });
  await expect
    .poll(async () => (await active.boundingBox())?.width)
    .toBeLessThan(page.viewportSize()!.width / 2);
  await page.setViewportSize({ width: 390, height: 844 });
  await dock.getByRole('button', { name: 'Observatory' }).click();
  await expect(active).toBeHidden();
  await button('Close Observatory').click();
  await expect(search).toHaveValue('test query');
  await button('Close Workflows').click();
  await expect(dock).toHaveCount(0);
  await expect(page).toHaveURL(/\/assistant$/);
});
