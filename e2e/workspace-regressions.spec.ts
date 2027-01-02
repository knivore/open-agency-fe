import { expect, test } from '@playwright/test';
import { backendUrl, devAuthHeaders, signInTo } from './support/session';

test('filters connector credentials and opens the model inventory', async ({ page }) => {
  await signInTo(page, '/integrations');
  await page.getByRole('tab', { name: 'Connections', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Search communications connectors' });
  const discord = page.getByRole('button', { name: /^Discord / });
  await expect(discord).toBeVisible();
  await search.fill('Telegram');
  await expect(discord).toBeHidden();
  const telegram = page.getByRole('button', { name: /^Telegram / });
  await telegram.click();
  await expect(telegram).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: 'Telegram', exact: true })).toBeVisible();
  await search.clear();
  await expect(discord).toBeVisible();
  await page.getByRole('tab', { name: 'Models', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Models & providers' })).toBeVisible();
});

test('cancelling an edit preserves the model preset across inventory tabs', async ({ page }) => {
  await signInTo(page, '/models');
  const edit = page.getByRole('button', { name: 'Edit preset' }).first();
  await edit.click();
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).not.toHaveValue('');
  const original = await name.inputValue();
  await name.fill('Unsaved preset');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  const discard = page.getByRole('alertdialog', { name: 'Discard model preset changes?' });
  await discard.getByRole('button', { name: 'Discard changes' }).click();
  await expect(discard).toBeHidden();
  await expect(name).toBeHidden();
  for (const label of [/^Available models/, /^Connections/, /^Model presets/]) {
    const tab = page.getByRole('tab', { name: label });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
  await edit.click();
  await expect(name).toHaveValue(original);
});

test('saves and finds a decision, then clears a compact pack link target', async ({
  page,
  request,
}) => {
  await signInTo(page, '/operations/memory');
  await page.getByRole('tab', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Add decision' }).click();
  const save = page.getByRole('button', { name: 'Save decision' });
  await expect(save).toBeDisabled();
  const summary = 'Browser decision ' + Date.now();
  await page.getByLabel('Decision summary').fill(summary);
  await page.getByLabel('Decision details').fill('Keep the source workflow with the decision.');
  const saved = page.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/memories')
  );
  await save.click();
  const response = await saved;
  expect(response.ok()).toBe(true);
  const memory = await response.json();
  expect(memory.id).toBeTruthy();
  try {
    expect(memory.summary).toBe(summary);
    await page.getByRole('tab', { name: /^Browse/ }).click();
    await page.getByRole('searchbox', { name: 'Search memory' }).fill(summary);
    await expect(page.getByText(summary, { exact: true }).first()).toBeVisible();
    await page.getByRole('tab', { name: /^Compact Conversations/ }).click();
    const workflow = page.getByLabel('Link target workflow');
    const target = page.getByLabel('Link target', { exact: true });
    await expect(target).toBeDisabled();
    await workflow.selectOption({ index: 1 });
    await expect(target).toBeEnabled();
    await expect(target).toHaveValue('workflow:');
    await workflow.selectOption('');
    await expect(target).toBeDisabled();
  } finally {
    const deleted = await request.delete(
      backendUrl + '/memories/' + encodeURIComponent(memory.id),
      { headers: devAuthHeaders() }
    );
    expect(deleted.ok()).toBe(true);
  }
});
