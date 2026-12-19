import { defineConfig, devices } from '@playwright/test';

/**
 * The LIVE check: the whole product against the real development Supabase
 * project (maktora-dev, from .env.local), on a production build. It creates a
 * throwaway account, writes, seals, opens, revokes, and deletes the account
 * again. Run it on purpose only: `pnpm test:live`. Never point it at
 * production.
 */
process.loadEnvFile?.('.env.local');

const PORT = Number(process.env.LIVE_PORT ?? 3300);
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './tests/live',
  outputDir: './test-results/live',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  // Real round trips to Supabase Cloud, often from a cold server: slower than the fixtures.
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: { baseURL: BASE_URL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    {
      name: 'phone-390',
      use: {
        ...devices['iPhone 13'],
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 300_000,
    env: { NEXT_PUBLIC_APP_URL: BASE_URL, ENABLE_DEV_ROUTES: '' },
  },
});
