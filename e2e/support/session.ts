import { expect, type Page } from '@playwright/test';

export const userId =
  process.env.E2E_DEV_AUTH_USER_ID ?? process.env.DEV_AUTH_USER_ID ?? 'dev-user';
export const email =
  process.env.E2E_DEV_AUTH_EMAIL ?? process.env.DEV_AUTH_EMAIL ?? 'dev@example.com';
export const backendUrl = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8000';
export function devAuthHeaders() {
  return {
    'x-agency-user-id': userId,
    'x-agency-user-email': email,
    'x-agency-user-name': process.env.E2E_DEV_AUTH_NAME ?? process.env.DEV_AUTH_NAME ?? 'Dev User',
    'x-agency-auth-provider': 'dev-auth',
    'x-agency-provider-subject': userId,
    'x-agency-provider-account-id': email,
  };
}

export async function signInTo(page: Page, path: string) {
  await page.goto('/login?callbackUrl=' + encodeURIComponent(path), { timeout: 60000 });
  if (new URL(page.url()).pathname === '/login') {
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page
      .getByLabel('Password', { exact: true })
      .fill(process.env.E2E_DEV_AUTH_PASSWORD ?? process.env.DEV_AUTH_PASSWORD ?? 'change-me');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  // A cold Next.js server can compile the protected route after authentication succeeds.
  await expect(page).toHaveURL((url) => url.pathname === path.split('?')[0], { timeout: 60000 });
}
