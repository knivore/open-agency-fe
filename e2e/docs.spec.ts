import { expect, test } from '@playwright/test';

test('workspace documentation retains chat and separates guide and workspace search', async ({
  page,
}) => {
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
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await nav.getByRole('link', { name: 'Documentation' }).click();
  await expect(page).toHaveURL(/\/docs$/, { timeout: 15000 });
  await expect(page.getByRole('button', { name: 'Browse guides' })).toBeEnabled();
  await expect(nav.getByRole('link', { name: 'Voice' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Voice', exact: true })).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  await page.keyboard.press('Control+k');
  await expect(page.getByPlaceholder('Search pages, workflows, and actions…')).toBeVisible();
  const search = page.getByRole('combobox', { name: 'Find a guide' });
  await expect(search).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Control+/');
  await search.fill('Frigate');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/docs\/sensors$/);
  await page.getByRole('button', { name: /^Expand .+ conversation$/ }).click();
  await page.getByRole('article').getByRole('link', { name: 'Overview' }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole('region', { name: 'Assistant chat' })).toBeVisible();
});

test('public handbook supports keyboard search and guide navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/docs');
  await expect(page.getByRole('heading', { name: 'Open Agency docs' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled();
  await page.keyboard.press('Control+k');
  const input = page.getByRole('combobox', { name: 'Find a guide' });
  await input.fill('no-such-guide');
  await expect(page.getByText(/No matching guides/)).toBeVisible();
  await input.fill('Frigate');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/docs\/sensors$/);
  await page.getByRole('link', { name: 'Verify a camera reading' }).click();
  await expect(page).toHaveURL(/#verify-a-camera-reading$/);
  expect(errors).toEqual([]);
});

test('mobile readers can reach setup instructions while signed out', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/docs');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Installation', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Installation', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Setup', exact: true })).toHaveAttribute(
    'href',
    '/setup'
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
