// Browser end-to-end tests (npm run test:e2e). They need the API on http://localhost:3000 with a
// migrated database and an admin from the seed (E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD).
// The web app is built and served by `vite preview`, which proxies /api like Caddy does in production.
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1, // one admin account: tests sign in and out, so they run one after another
  // In CI the github reporter turns failures into annotations readable on the run page.
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort --open false`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
