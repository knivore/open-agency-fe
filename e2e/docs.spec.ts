import { signInTo } from './support/session';
import { expect, test } from '@playwright/test';

test('workspace documentation retains chat and separates guide and workspace search', async ({
  page,
}) => {
  await signInTo(page, '/docs');
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await expect(nav.getByRole('link', { name: 'Documentation' })).toBeVisible();
  await expect(page).toHaveURL(/\/docs$/, { timeout: 15000 });
  const guides = page.getByRole('navigation', { name: 'Documentation guides' });
  await expect(guides).toBeVisible();
  await expect(guides.getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await guides.getByRole('link', { name: 'Agents and personas' }).click();
  await expect(page).toHaveURL(/\/docs\/agents$/);
  await expect(guides.getByRole('link', { name: 'Agents and personas' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  const allGuides = page.getByRole('button', { name: 'All guides' });
  await allGuides.click();
  const menu = page.getByRole('dialog', { name: 'All guides' });
  await menu.getByRole('link', { name: 'Further reading' }).click();
  await expect(page).toHaveURL(/\/docs\/reference$/);
  await expect(menu).toBeHidden();
  await allGuides.click();
  const current = menu.getByRole('link', { name: 'Further reading' });
  await expect(current).toBeFocused();
  await expect(current).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(allGuides).toBeFocused();
  await page.setViewportSize(desktop);
  await expect(guides).toBeVisible();

  await expect(nav.getByRole('link', { name: 'Observatory', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Voice', exact: true })).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  await page.keyboard.press('Control+k');
  await expect(page.getByPlaceholder('Search pages, workflows, and actions…')).toBeVisible();
  const search = page.getByRole('combobox', { name: 'Find a guide' });
  await expect(search).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Control+/');
  await search.fill('Memory');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/docs\/memory$/);
  await page.getByRole('button', { name: /^Expand .+ conversation$/ }).click();
  await page.getByRole('article').getByRole('link', { name: 'Overview' }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole('region', { name: 'Assistant chat' })).toBeVisible();
});

test(
  'public handbook supports keyboard search and guide navigation',
  { tag: '@standalone' },
  async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/docs');
    await expect(
      page.getByRole('heading', { name: 'Open Agency docs' })
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Search documentation' })
    ).toBeEnabled();
    // Closing search restores focus to this button. Enter must only open the guide.
    const theme = page.getByRole('button', {
      name: /^Switch to (light|dark) mode$/,
    });
    await theme.click();
    const themeLabel = (await theme.getAttribute('aria-label')) ?? '';
    await page.keyboard.press('Control+k');
    const input = page.getByRole('combobox', { name: 'Find a guide' });
    await input.fill('no-such-guide');
    await expect(page.getByText(/No matching guides/)).toBeVisible();
    await input.fill('Agents and personas');
    await input.press('Enter');
    await expect(page).toHaveURL(/\/docs\/agents$/);
    await expect(theme).toHaveAttribute('aria-label', themeLabel);
    await page
      .getByRole('link', { name: 'Give a specialist a testable brief' })
      .click();
    await expect(page).toHaveURL(/#give-a-specialist-a-testable-brief$/);
    expect(errors).toEqual([]);
  }
);

test(
  'old FAQ bookmarks open the original answer and handbook search can switch answers',
  { tag: '@standalone' },
  async ({ page }) => {
    await page.goto('/help/faq#faq-how-do-i-connect-an-mcp-server');
    await expect(page).toHaveURL(
      /\/docs\/faq#faq-how-do-i-connect-an-mcp-server$/
    );
    await expect(
      page.getByRole('button', { name: 'How do I connect an MCP server?' })
    ).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', { name: 'Search documentation' }).click();
    const input = page.getByRole('combobox', { name: 'Find a guide' });
    await input.fill('FAQ schedule');
    await input.press('Enter');
    await expect(
      page.getByRole('button', {
        name: 'Why is a workflow not running on schedule?',
      })
    ).toHaveAttribute('aria-expanded', 'true');
    await expect(
      page
        .getByRole('region', {
          name: 'Why is a workflow not running on schedule?',
        })
        .getByRole('link', { name: 'Link to this answer' })
    ).toHaveAttribute('href', '#faq-why-is-a-workflow-not-running-on-schedule');
  }
);

test(
  'mobile readers can reach setup instructions while signed out',
  { tag: '@standalone' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/docs');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('link', { name: 'Installation', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Installation', exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Setup', exact: true })
    ).toHaveAttribute('href', '/setup');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    ).toBe(true);
  }
);
