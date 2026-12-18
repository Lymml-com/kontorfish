import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { storybookAngularVitest } from '@storybook/angular-vite/vitest';
import { playwright } from '@vitest/browser-playwright';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Runs every story as a Vitest test in a headless Chromium (`nx run storybook:test-storybook`).
// Kept apart from the jsdom unit tests, which the @nx/vitest plugin picks up from vite.config.mts.
export default defineConfig({
  plugins: [
    // First, so its setup file loads @angular/compiler before Storybook's own setup imports Angular.
    storybookAngularVitest({ tsConfig: 'storybook/tsconfig.json' }),
    storybookTest({ configDir: path.join(import.meta.dirname, '.storybook') }),
  ],
  test: {
    name: 'storybook',
    // In GitHub Actions: failed stories as annotations, and results as JSON for build/test-report.sh.
    reporters: process.env['GITHUB_ACTIONS']
      ? [
          'default',
          ['github-actions', { jobSummary: { enabled: false } }],
          [
            'json',
            {
              outputFile: path.join(
                import.meta.dirname,
                '../test-results/storybook.json',
              ),
            },
          ],
        ]
      : ['default'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({}),
      instances: [{ browser: 'chromium' }],
    },
  },
});
