import preview from '#storybook/preview';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { sharedTranslations } from '../translations/shared.translations';
import { provideTranslations } from '../translations/translations';
import { ShowMore } from './show-more';

const meta = preview.meta({
  title: 'Shared/ShowMore',
  component: ShowMore,
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'en', sharedTranslations)],
    }),
  ],
  args: { requested: fn() },
});

export const Available = meta.story({
  args: { status: 'available' },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }));
    await expect(args.requested).toHaveBeenCalledOnce();
  },
});

export const Loading = meta.story({
  args: { status: 'loading' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading…');
    await expect(canvas.queryByRole('button')).toBeNull();
  },
});

export const Failed = meta.story({
  args: { status: 'failed' },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "More transactions couldn't be loaded.",
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.requested).toHaveBeenCalledOnce();
  },
});

/** Everything is shown. */
export const Nothing = meta.story({
  args: { status: 'none' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button')).toBeNull();
    await expect(canvas.queryByRole('status')).toBeNull();
  },
});
