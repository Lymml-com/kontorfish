import { defineConfig, devices } from '@playwright/test';
import { firstUserSession } from './first-user';

export default defineConfig({
  testDir: './tests',
  forbidOnly: !!process.env['CI'],
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // The app's single entry point: the image (default) or, for example, the Aspire web endpoint.
    baseURL:
      process.env['BASE_URL'] ??
      `http://localhost:${process.env['KONTORFISH_PORT'] ?? 8080}`,
    trace: 'retain-on-failure',
  },
  // Sign-up works once per database, so it runs first. Other tests start with its session, unless they need a
  // signed-out visitor.
  projects: [
    { name: 'first-sign-up', testMatch: 'first-sign-up.setup.ts', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'chromium',
      testIgnore: 'container-restart.spec.ts',
      dependencies: ['first-sign-up'],
      use: { ...devices['Desktop Chrome'], storageState: firstUserSession },
    },
    // Last and on its own, because the app is down while its container restarts.
    {
      name: 'container-restart',
      testMatch: 'container-restart.spec.ts',
      dependencies: ['chromium'],
      use: { ...devices['Desktop Chrome'], storageState: firstUserSession },
    },
  ],
});
