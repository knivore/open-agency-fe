import { expect, test, type Page } from '@playwright/test';

import { signInTo, userId } from './support/session';

const legacy = 'agency:user-preferences:v1';
const current = 'agency:user-preferences:v2';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function switchHome(page: Page, from: 'Voice' | 'Workspace') {
  const trigger = button(page, 'Home: ' + from);
  if (
    page.viewportSize()!.width < 640 ||
    (from === 'Workspace' && page.viewportSize()!.width < 1024)
  ) {
    await button(page, 'Open navigation menu').click();
  }
  await trigger.click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(2);
  const to = from === 'Voice' ? 'Workspace' : 'Voice';
  await page.getByRole('menuitemradio', { name: new RegExp('^' + to) }).click();
  await expect(page).toHaveURL(from === 'Voice' ? /\/workspace$/ : /\/assistant$/);
}

test('a migrated home retains a draft across both destinations without opening a microphone', async ({
  page,
}) => {
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({ interfaceMode: 'intermediate', assistantLauncherMode: 'hidden' })
    );
    navigator.mediaDevices.getUserMedia = async () => {
      sessionStorage.setItem('unexpectedCapture', 'true');
      throw new DOMException('Denied', 'NotAllowedError');
    };
  }, legacy);
  await signInTo(page, '/assistant');
  const options = page.locator('summary[aria-label="Voice options"]');
  await options.click();
  await button(page, 'Type a message').click();
  const input = page.getByRole('textbox', { name: /^Message / });
  await input.fill('keep this draft');
  await switchHome(page, 'Voice');
  await expect(page.locator('[data-workspace-home]')).toBeVisible();
  await switchHome(page, 'Workspace');
  await expect(options).toBeVisible();
  if (!(await input.isVisible())) {
    await options.click();
    await button(page, 'Type a message').click();
  }
  await expect(input).toHaveValue('keep this draft');
  await switchHome(page, 'Voice');
  await page.reload();
  await expect(page.locator('[data-workspace-home]')).toBeVisible();
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), current)
  ).toMatchObject({ home: 'workspace', assistantLauncherMode: 'hidden' });
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), legacy)
  ).toMatchObject({ interfaceMode: 'intermediate' });
  expect(await page.evaluate(() => sessionStorage.getItem('unexpectedCapture'))).toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
  await switchHome(page, 'Workspace');
  await expect(options).toBeVisible();
  await switchHome(page, 'Voice');
  await expect(page.locator('[data-workspace-home]')).toBeVisible();
});

test('a canceled page close preserves its work and the parent audio controls', async ({ page }) => {
  await signInTo(page, '/assistant');
  await page.locator('summary[aria-label="Voice options"]').click();
  await button(page, 'Open a page').click();
  await page
    .getByRole('dialog', { name: 'Open a page' })
    .getByRole('button', { name: 'Workflows', exact: true })
    .click();
  const frame = page.frameLocator('iframe[title="Workflows"]');
  const search = frame.getByPlaceholder('Search workflows');
  await search.fill('pending filter');
  // Exercise the same cancelable guard used by the workflow editor without writing to a backend.
  await search.evaluate((node) =>
    node.ownerDocument.defaultView!.addEventListener('beforeunload', (e) => e.preventDefault(), {
      once: true,
    })
  );
  const confirmation = page.waitForEvent('dialog', { timeout: 5000 }).then(async (dialog) => {
    expect(dialog.type()).toBe('confirm');
    await dialog.dismiss();
  });
  await Promise.all([confirmation, button(page, 'Close Workflows').click()]);
  await expect(search).toHaveValue('pending filter');
  await expect(frame.locator('[data-voice-phase]')).toHaveCount(0);
  await expect(
    page
      .getByRole('group', { name: 'Page windows' })
      .getByRole('button', { name: 'Start live voice' })
  ).toBeVisible();
  const dock = page.getByRole('group', { name: 'Page windows' });
  await dock.getByRole('button', { name: 'Mute voice replies', exact: true }).click();
  await dock.getByRole('button', { name: 'Unmute voice replies', exact: true }).click();
  await button(page, 'Close Workflows').click();
  await expect(page.locator('iframe[title="Workflows"]')).toHaveCount(0);
});

test('a home switch never activates a saved continuous microphone', async ({ page }) => {
  await page.addInitScript(
    ({ key, id }) => {
      localStorage.setItem(key, JSON.stringify({ home: 'workspace' }));
      localStorage.setItem(
        'agency:voice:v1:' + id,
        JSON.stringify({ enabled: true, always: true })
      );
      navigator.mediaDevices.getUserMedia = async () => {
        sessionStorage.setItem('captureAttempt', 'yes');
        throw new DOMException('Denied', 'NotAllowedError');
      };
    },
    { key: current, id: userId }
  );
  await signInTo(page, '/workspace');
  await expect(page.locator('[data-workspace-home]')).toBeVisible();
  await switchHome(page, 'Workspace');
  await expect(page.locator('summary[aria-label="Voice options"]')).toBeVisible();
  await expect(button(page, 'Start live voice')).toBeEnabled();
  await switchHome(page, 'Voice');
  await expect(page.locator('[data-workspace-home]')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('captureAttempt'))).toBeNull();
});

test('Voice and Workspace work for this tab when local storage is denied', async ({ page }) => {
  await signInTo(page, '/assistant');
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Denied', 'SecurityError');
      },
    })
  );
  await page.reload();
  await expect(page.locator('summary[aria-label="Voice options"]')).toBeVisible();
  await switchHome(page, 'Voice');
  await expect(page.locator('[data-workspace-home]')).toBeVisible();
  await switchHome(page, 'Workspace');
  await expect(page.locator('summary[aria-label="Voice options"]')).toBeVisible();
});

test('Workspace can continue a minimized Voice page without embedding the assistant', async ({
  page,
}) => {
  await signInTo(page, '/assistant');
  await page.locator('summary[aria-label="Voice options"]').click();
  await button(page, 'Open a page').click();
  await page
    .getByRole('dialog', { name: 'Open a page' })
    .getByRole('button', { name: 'Workflows', exact: true })
    .click();
  await expect(
    page.frameLocator('iframe[title="Workflows"]').getByPlaceholder('Search workflows')
  ).toBeVisible();
  await button(page, 'Minimize Workflows').click();
  await switchHome(page, 'Voice');
  await page.getByRole('link', { name: 'Continue in Workflows' }).click();
  await expect(page).toHaveURL(/\/workflows$/);
  await expect(page.getByPlaceholder('Search workflows')).toBeVisible();
  await expect(page.locator('iframe[title="Workflows"]')).toHaveCount(0);
  await expect(button(page, 'Home: Workspace')).toBeVisible();
});
