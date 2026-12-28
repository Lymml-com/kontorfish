import preview from '#storybook/preview';
import { provideTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { healthTranslations } from '../translations/health.translations';
import { HealthStatus } from './health-status';

const meta = preview.meta({
  title: 'Health/HealthStatus',
  component: HealthStatus,
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'en', healthTranslations)],
    }),
  ],
  args: { loading: false, refresh: fn() },
});

export const Healthy = meta.story({
  args: {
    health: {
      status: 'healthy',
      apiReachable: true,
      databaseReachable: true,
      migrationsApplied: true,
      version: '1.2.3',
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('health-status')).toHaveTextContent(
      'Healthy',
    );
    await expect(canvas.getByTestId('database-reachable')).toHaveTextContent(
      'Reachable',
    );
    await expect(canvas.getByTestId('migrations-applied')).toHaveTextContent(
      'Applied',
    );
    await expect(canvas.getByTestId('version')).toHaveTextContent('1.2.3');
  },
});

export const Unhealthy = meta.story({
  args: {
    health: {
      status: 'unhealthy',
      apiReachable: true,
      databaseReachable: true,
      migrationsApplied: false,
      version: '1.2.3',
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('health-status')).toHaveTextContent(
      'Unhealthy',
    );
    await expect(canvas.getByTestId('migrations-applied')).toHaveTextContent(
      'Pending',
    );
  },
});

export const ApiUnreachable = meta.story({
  args: {
    health: {
      status: 'unhealthy',
      apiReachable: false,
      databaseReachable: false,
      migrationsApplied: false,
      version: null,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('health-status')).toHaveTextContent(
      'Unhealthy',
    );
    await expect(canvas.getByTestId('api-reachable')).toHaveTextContent(
      'Unreachable',
    );
    await expect(canvas.queryByTestId('database-reachable')).toBeNull();
  },
});

export const Loading = meta.story({
  args: { health: null, loading: true },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Checking');
    const checkAgain = canvas.getByRole('button', { name: 'Check again' });
    await expect(checkAgain).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(checkAgain);

    await expect(args.refresh).not.toHaveBeenCalled();
  },
});

export const CheckAgain = meta.story({
  args: Healthy.input.args,
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Check again' }));

    await expect(args.refresh).toHaveBeenCalledOnce();
  },
});
