import { defineMain } from '@storybook/angular-vite/node';

// One Storybook for the whole workspace: it picks up the stories next to the components in libs/.
export default defineMain({
  framework: {
    name: '@storybook/angular-vite',
    options: { tsconfig: 'storybook/tsconfig.json' },
  },
  stories: ['../../libs/**/*.stories.ts'],
  addons: ['@storybook/addon-vitest', 'msw-storybook-addon'],
  // Serves mockServiceWorker.js for msw-storybook-addon.
  staticDirs: ['../public'],
  async viteFinal(config) {
    const { mergeConfig } = await import('vite');
    return mergeConfig(config, {
      // Resolves the @kontorfish/* paths from tsconfig.base.json.
      resolve: { tsconfigPaths: true },
      // Pre-bundled up front: a dependency found mid-run makes Vite reload, which fails that run.
      optimizeDeps: {
        include: [
          '@angular/core',
          '@angular/common',
          '@angular/forms',
          '@angular/router',
          '@angular/cdk/dialog',
          '@ngrx/signals',
          '@ngrx/signals/rxjs-interop',
          '@jsverse/transloco',
          'rxjs',
          'msw',
          '@faker-js/faker',
        ],
      },
    });
  },
});
