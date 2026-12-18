import { defineConfig, devices } from '@playwright/test';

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
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
