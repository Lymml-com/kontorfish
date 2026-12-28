import preview from '#storybook/preview';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { payeesTranslations } from '../translations/payees.translations';
import { PayeeMerge } from './payee-merge';

const translatedInto = (language: 'en' | 'de') =>
  applicationConfig({
    providers: [
      provideTranslations(
        () => language,
        sharedTranslations,
        payeesTranslations,
      ),
    ],
  });

const meta = preview.meta({
  title: 'Payees/PayeeMerge',
  component: PayeeMerge,
  decorators: [translatedInto('en')],
  args: {
    name: 'Rewe Markt',
    status: 'loaded',
    others: [
      { id: '1', name: 'Edeka' },
      { id: '2', name: 'Rewe' },
    ],
    errors: [],
    saving: false,
    chosen: fn(),
    retry: fn(),
  },
});

/** With the keyboard alone. */
export const Choose = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole('form', { name: 'Merge into another payee' }),
    ).toBeVisible();
    const choice = canvas.getByRole('combobox', { name: 'Payee to keep' });
    await expect(choice).toHaveAccessibleDescription(
      'Everything that names “Rewe Markt” will name the payee you keep. You can check it before anything changes.',
    );
    await expect(
      canvas.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Choose a payee', 'Edeka', 'Rewe']);

    await userEvent.tab();
    await expect(choice).toHaveFocus();
    await userEvent.selectOptions(choice, 'Rewe');
    await userEvent.tab();
    await expect(
      canvas.getByRole('button', { name: 'Merge into…' }),
    ).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    await expect(args.chosen).toHaveBeenCalledExactlyOnceWith('2');
  },
});

export const NothingChosen = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Merge into…' }));

    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Choose the payee to keep.',
    );
    await expect(args.chosen).not.toHaveBeenCalled();

    await userEvent.selectOptions(
      canvas.getByLabelText('Payee to keep'),
      'Edeka',
    );
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
});

export const NoOtherPayee = meta.story({
  args: { others: [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText('There is no other payee to merge this one into.'),
    ).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
});

export const Loading = meta.story({
  args: { status: 'loading', others: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

export const LoadFailed = meta.story({
  args: { status: 'failed', others: [] },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your payees couldn't be loaded.",
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(args.retry).toHaveBeenCalledOnce();
  },
});

/** Why nothing was merged. */
export const Rejected = meta.story({
  args: {
    errors: [{ reason: 'outdated' }, { reason: 'missing' }],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas
        .getAllByRole('listitem')
        .map((message) => message.textContent?.trim()),
    ).toEqual([
      'One of the two payees has been changed in the meantime, so nothing was merged. Go back to your payees and open this one again to see the current state.',
      "Nothing was merged, because one of the two payees doesn't exist any more. Go back to your payees to see their current state.",
    ]);
  },
});

export const Saving = meta.story({
  args: { saving: true },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.selectOptions(
      canvas.getByLabelText('Payee to keep'),
      'Rewe',
    );
    const merge = canvas.getByRole('button', { name: 'Merge into…' });
    await expect(merge).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(merge);

    await expect(args.chosen).not.toHaveBeenCalled();
  },
});

export const InGerman = meta.story({
  decorators: [translatedInto('de')],
  args: { errors: [{ reason: 'missing' }] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('form', {
        name: 'Mit einem anderen Zahlungspartner zusammenführen',
      }),
    ).toBeVisible();
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Es wurde nichts zusammengeführt, weil es einen der beiden Zahlungspartner nicht mehr gibt.',
    );
    await expect(
      canvas.getByRole('button', { name: 'Zusammenführen mit …' }),
    ).toBeVisible();
  },
});
