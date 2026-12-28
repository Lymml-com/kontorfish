import preview from '#storybook/preview';
import { signal } from '@angular/core';
import { getGetHealthMockHandler503 } from '@kontorfish/health/api-client/mocks';
import { HealthReport, HealthStore } from '@kontorfish/health/data-access';
import { healthTranslations } from '@kontorfish/health/ui';
import { provideApi } from '@kontorfish/shared/data-access';
import { provideTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { expect, fn, waitFor } from 'storybook/test';
import { HealthPage } from './health-page';

const healthy: HealthReport = {
  status: 'healthy',
  apiReachable: true,
  databaseReachable: true,
  migrationsApplied: true,
  version: '1.2.3',
};

/** Stands in for HealthStore, so the page renders a fixed report without calling the API. */
function fakeHealthStore(report: HealthReport) {
  return {
    report: signal<HealthReport | null>(report).asReadonly(),
    loading: signal(false).asReadonly(),
    load: fn(),
  };
}

const withFakeStore = (store: ReturnType<typeof fakeHealthStore>) =>
  moduleMetadata({ providers: [{ provide: HealthStore, useValue: store }] });

const meta = preview.meta({
  title: 'Health/HealthPage',
  component: HealthPage,
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'en', healthTranslations)],
    }),
  ],
});

export const Healthy = meta.story({
  decorators: [withFakeStore(fakeHealthStore(healthy))],
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('health-status')).toHaveTextContent(
      'Healthy',
    );
    await expect(canvas.getByTestId('version')).toHaveTextContent('1.2.3');
  },
});

export const Unhealthy = meta.story({
  decorators: [
    withFakeStore(
      fakeHealthStore({
        status: 'unhealthy',
        apiReachable: true,
        databaseReachable: false,
        migrationsApplied: false,
        version: '1.2.3',
      }),
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('health-status')).toHaveTextContent(
      'Unhealthy',
    );
    await expect(canvas.getByTestId('database-reachable')).toHaveTextContent(
      'Unreachable',
    );
  },
});

const reloadingStore = fakeHealthStore(healthy);

export const CheckAgain = meta.story({
  decorators: [withFakeStore(reloadingStore)],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Check again' }));

    await expect(reloadingStore.load).toHaveBeenCalledOnce();
  },
});

/** The real store against the API mocked at the HTTP level with the generated MSW handlers. */
export const UnhealthyFromApi = meta.story({
  decorators: [
    applicationConfig({ providers: [provideApi()] }),
    moduleMetadata({ providers: [HealthStore] }),
  ],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetHealthMockHandler503({
        status: 'unhealthy',
        databaseReachable: true,
        migrationsApplied: false,
        version: '1.2.3',
      }),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByTestId('health-status')).toHaveTextContent(
      'Unhealthy',
    );
    await expect(canvas.getByTestId('api-reachable')).toHaveTextContent(
      'Reachable',
    );
    await expect(canvas.getByTestId('migrations-applied')).toHaveTextContent(
      'Pending',
    );
  },
});

const requested = fn();

export const FocusAfterCheckingAgain = meta.story({
  decorators: [
    applicationConfig({ providers: [provideApi()] }),
    moduleMetadata({ providers: [HealthStore] }),
  ],
  beforeEach: ({ msw }) => {
    requested.mockClear();
    msw.use(
      http.get('*/api/health', async () => {
        requested();
        // Long enough for the browser to take the focus from a disabled button.
        await delay(100);
        return new HttpResponse(null, { status: 500 });
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const checkAgain = canvas.getByRole('button', { name: 'Check again' });
    const answered = () =>
      waitFor(() => expect(checkAgain).not.toHaveAttribute('aria-disabled'));
    await answered();

    checkAgain.focus();
    await userEvent.keyboard('{Enter}{Enter}');
    await expect(checkAgain).toHaveAttribute('aria-disabled', 'true');
    await answered();

    await expect(checkAgain).toHaveFocus();
    await expect(requested).toHaveBeenCalledTimes(2);
  },
});
