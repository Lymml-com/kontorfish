import preview from '#storybook/preview';
import { provideRouter } from '@angular/router';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn } from 'storybook/test';
import { payeesTranslations } from '../translations/payees.translations';
import { PayeeForm } from './payee-form';

const translatedInto = (language: 'en' | 'de') =>
  applicationConfig({
    providers: [
      provideRouter([]),
      provideTranslations(
        () => language,
        sharedTranslations,
        payeesTranslations,
      ),
    ],
  });

const meta = preview.meta({
  title: 'Payees/PayeeForm',
  component: PayeeForm,
  decorators: [translatedInto('en')],
  args: { name: 'Rwe', errors: [], saving: false, submitted: fn() },
});

/** With the keyboard alone. */
export const Rename = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(
      canvas.getByRole('form', { name: 'Edit payee' }),
    ).toBeVisible();
    const name = canvas.getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveValue('Rwe');
    await expect(name).toHaveAccessibleDescription(
      'The new name appears on everything that names this payee, including past transactions.',
    );

    await userEvent.tab();
    await expect(name).toHaveFocus();
    await userEvent.clear(name);
    await userEvent.keyboard('Rewe{Enter}');

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith('Rewe');
    await expect(canvas.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/payees(\?|$)/),
    );
  },
});

/** The User can correct the name and try again. */
export const NameTaken = meta.story({
  args: {
    errors: [
      {
        reason: 'invalidInput',
        code: 'name.takenByPayee',
        params: { id: '2', name: 'Rewe' },
      },
    ],
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'There is already a payee called “Rewe”. Choose a different name or merge the two payees.',
    );

    await userEvent.type(canvas.getByLabelText('Name'), ' Markt');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(args.submitted).toHaveBeenCalledExactlyOnceWith('Rwe Markt');
  },
});

export const Rejected = meta.story({
  args: {
    errors: [
      { reason: 'invalidInput', code: 'name.missing', params: {} },
      { reason: 'invalidInput', code: 'name.tooLong', params: { max: 100 } },
      { reason: 'invalidInput' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas
        .getAllByRole('listitem')
        .map((message) => message.textContent?.trim()),
    ).toEqual([
      'Enter a name.',
      'The name can have at most 100 characters.',
      'Kontorfish rejected your input. Check it and try again.',
    ]);
  },
});

/** What was entered stays when the error arrives. */
export const Outdated = meta.story({
  args: { errors: [{ reason: 'outdated' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'This payee has been changed in the meantime, so nothing was saved. Go back to your payees and open it again to see its current state.',
    );
  },
});

export const Missing = meta.story({
  args: { errors: [{ reason: 'missing' }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "The new name couldn't be saved, because this payee doesn't exist any more.",
    );
  },
});

export const Saving = meta.story({
  args: { saving: true },
  play: async ({ args, canvas, userEvent }) => {
    const save = canvas.getByRole('button', { name: 'Save' });
    await expect(save).toHaveAttribute('aria-disabled', 'true');

    await userEvent.click(save);

    await expect(args.submitted).not.toHaveBeenCalled();
  },
});

export const InGerman = meta.story({
  decorators: [translatedInto('de')],
  args: {
    errors: [
      {
        reason: 'invalidInput',
        code: 'name.takenByPayee',
        params: { id: '2', name: 'Rewe' },
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('form', { name: 'Zahlungspartner bearbeiten' }),
    ).toBeVisible();
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Es gibt schon einen Zahlungspartner namens „Rewe“. Wähle einen anderen Namen oder führe die beiden Zahlungspartner zusammen.',
    );
  },
});
