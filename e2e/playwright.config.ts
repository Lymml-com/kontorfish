import { defineConfig, devices } from '@playwright/test';
import { firstUserSession } from './first-user';

export default defineConfig({
  testDir: './tests',
  // All tests sign in as the one User there can be. After a failed attempt, the API rejects all but one of several
  // simultaneous sign-ins, because each of them resets the failure count.
  workers: 1,
  forbidOnly: !!process.env['CI'],
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // The app's single entry point: the image (default) or, for example, the Aspire web endpoint.
    baseURL:
      process.env['BASE_URL'] ??
      `http://localhost:${process.env['KONTORFISH_PORT'] ?? 8080}`,
    trace: 'retain-on-failure',
  },
  // Sign-up works once per database, so it runs first. Every other test starts with its session.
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
