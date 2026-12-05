import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/*.spec.ts'],
  fullyParallel: false,
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env['PLAYWRIGHT_RR_BASE_URL'] || 'http://localhost:4205',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'cmd.exe /c npx nx serve portfolio-rr --port 4205',
    url: 'http://localhost:4205',
    reuseExistingServer: true,
    timeout: 180 * 1000,
  },
});
