import preview from '#storybook/preview';
import { DIALOG_DATA } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import { sharedTranslations } from '../translations/shared.translations';
import { provideTranslations } from '../translations/translations';
import { FormDialog, injectOpenFormDialog } from './form-dialog';

interface Shown {
  status: 'loading' | 'failed' | 'loaded';
  saving?: boolean;
  note?: string;
  retry?: () => void;
}

@Component({
  selector: 'kf-form-dialog-story-content',
  imports: [FormDialog],
  template: `
    <kf-form-dialog
      #dialog
      heading="Edit drink"
      description="Coffee"
      [status]="shown.status"
      [saving]="shown.saving ?? false"
      (retry)="shown.retry?.()"
    >
      @if (shown.status === 'loaded') {
        <form>
          <textarea aria-label="Note" [textContent]="shown.note"></textarea>
          <button type="button" (click)="dialog.cancel()">Cancel</button>
        </form>
      }
    </kf-form-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Content {
  protected readonly shown = inject<Shown>(DIALOG_DATA);
}

@Component({
  selector: 'kf-form-dialog-story',
  template: `<button type="button" (click)="open()">Edit</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FormDialogStory {
  readonly shown = input.required<Shown>();
  readonly closed = output();
  private readonly openDialog = injectOpenFormDialog();

  protected async open(): Promise<void> {
    await this.openDialog(Content, this.shown());
    this.closed.emit();
  }
}

const meta = preview.meta({
  title: 'Shared/FormDialog',
  component: FormDialogStory,
  decorators: [
    applicationConfig({
      providers: [provideTranslations(() => 'en', sharedTranslations)],
    }),
  ],
  args: { shown: { status: 'loaded' }, closed: fn() },
});

const findDialog = () => screen.findByRole('dialog', { name: 'Edit drink' });

export const Loaded = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const open = canvas.getByRole('button', { name: 'Edit' });
    await userEvent.click(open);
    const dialog = await findDialog();
    await expect(dialog).toHaveAccessibleDescription('Coffee');
    await waitFor(() => expect(dialog).toHaveFocus());

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );

    await waitFor(() => expect(args.closed).toHaveBeenCalledOnce());
    await expect(open).toHaveFocus();
  },
});

export const Loading = meta.story({
  args: { shown: { status: 'loading' } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }));
    const dialog = within(await findDialog());
    await expect(dialog.getByRole('status')).toHaveTextContent('Loading…');

    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(args.closed).toHaveBeenCalledOnce());
  },
});

/** The API can return other line breaks than the field has. That is no change. */
export const OtherLineBreaks = meta.story({
  args: { shown: { status: 'loaded', note: 'Black\r\nNo sugar' } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }));
    const dialog = within(await findDialog());
    await expect(dialog.getByLabelText('Note')).toHaveValue('Black\nNo sugar');

    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(args.closed).toHaveBeenCalledOnce());
  },
});

const retry = fn();

export const Failed = meta.story({
  args: { shown: { status: 'failed', retry } },
  play: async ({ canvas, userEvent }) => {
    retry.mockClear();
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }));
    const dialog = within(await findDialog());
    await expect(dialog.getByRole('alert')).toHaveTextContent(
      "The form couldn't be loaded. Check your connection and try again.",
    );

    await userEvent.click(dialog.getByRole('button', { name: 'Try again' }));

    await expect(retry).toHaveBeenCalledOnce();
  },
});

/** Nothing the User does closes it. */
export const Saving = meta.story({
  args: { shown: { status: 'loaded', saving: true } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }));
    const dialog = await findDialog();

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );

    await expect(dialog).toBeVisible();
  },
});
