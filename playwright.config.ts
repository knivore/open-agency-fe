import { randomUUID } from 'node:crypto';
import { defineConfig } from '@playwright/test';
import nextEnv from '@next/env';

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const standalone = process.env.E2E_STANDALONE === '1';
const frontendBaseUrl = standalone
  ? 'http://127.0.0.1:3267'
  : (process.env.E2E_FRONTEND_URL ?? 'http://localhost:3000');

export default defineConfig({
  testDir: './e2e',
  webServer: standalone
    ? {
        command: 'npm run dev -- --hostname 127.0.0.1 --port 3267',
        url: frontendBaseUrl + '/docs',
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
          NEXT_TELEMETRY_DISABLED: '1',
          AUTH_SECRET: randomUUID(),
          AUTH_TRUST_HOST: 'true',
          // Signed-out docs must work without the developer's running backend.
          AGENCY_INTERNAL_API_BASE_URL: 'http://127.0.0.1:1',
          NEXT_PUBLIC_AGENCY_API_BASE_URL: '/api/agency',
        },
      }
    : undefined,
  fullyParallel: false,
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: frontendBaseUrl,
    channel: process.env.E2E_BROWSER_CHANNEL,
    headless: true,
  },
});
