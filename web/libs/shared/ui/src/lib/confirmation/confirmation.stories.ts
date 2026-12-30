import { clickOutside, dialogsClosed, pressEscape } from '#storybook/dialogs';
import preview from '#storybook/preview';
import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { sharedTranslations } from '../translations/shared.translations';
import { provideTranslations } from '../translations/translations';
import { injectConfirm } from './confirmation';

@Component({
  selector: 'kf-confirmation-story',
  template: `
    <button type="button" (click)="ask()">Delete Coffee</button>
    <button type="button" (click)="ask('Go back')">Save Coffee</button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ConfirmationStory {
  readonly answered = output<boolean>();
  private readonly confirm = injectConfirm();

  protected async ask(cancelLabel?: string): Promise<void> {
    this.answered.emit(
      await this.confirm({
        question: 'Delete “Coffee”?',
        explanation: ['It is gone then.', "This can't be undone."],
        confirmLabel: 'Delete',
        cancelLabel,
      }),
    );
  }
}

const meta = preview.meta({
  title: 'Shared/Confirmation',
  component: ConfirmationStory,
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'en', sharedTranslations)],
    }),
  ],
  args: { answered: fn() },
});

export const Confirmed = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', { name: 'Delete Coffee' });
    await userEvent.click(open);
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete “Coffee”?',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAccessibleDescription(
      "It is gone then. This can't be undone.",
    );

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await dialogsClosed();
    await expect(args.answered).toHaveBeenCalledExactlyOnceWith(true);
    await expect(open).toHaveFocus();
  },
});

export const Cancelled = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save Coffee' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Go back' }),
    );

    await dialogsClosed();
    await expect(args.answered).toHaveBeenCalledExactlyOnceWith(false);
  },
});

/** The focus starts on the harmless choice, stays in the dialog and returns afterwards. */
export const Keyboard = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', { name: 'Delete Coffee' });
    open.focus();
    await userEvent.keyboard('{Enter}');
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toHaveFocus());
    await userEvent.tab();
    await expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
    await userEvent.tab();
    await expect(cancel).toHaveFocus();

    await pressEscape();

    await dialogsClosed();
    await expect(args.answered).toHaveBeenCalledExactlyOnceWith(false);
    await expect(open).toHaveFocus();
  },
});

export const ClickOutside = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', { name: 'Delete Coffee' });
    await userEvent.click(open);
    await screen.findByRole('dialog');
    await clickOutside();

    await dialogsClosed();
    await expect(args.answered).toHaveBeenCalledExactlyOnceWith(false);
    await expect(open).toHaveFocus();
  },
});
