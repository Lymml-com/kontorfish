import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DialogLayout, injectOpenDialog } from '../dialog/dialog';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

export interface ConfirmationQuestion {
  question: string;
  /** Its paragraphs. */
  explanation: readonly string[];
  confirmLabel: string;
  /** "Cancel" if left out. */
  cancelLabel?: string;
}

/** Asks before something is done. Open it with `injectConfirm`. */
@Component({
  selector: 'kf-confirmation',
  imports: [DialogLayout],
  template: `
    <kf-dialog-layout [question]="data.question">
      @for (paragraph of data.explanation; track $index) {
        <p>{{ paragraph }}</p>
      }
      <!-- First, because the dialog gives it the focus. -->
      <button type="button" (click)="dialog.close()">
        {{ data.cancelLabel ?? shared('cancel') }}
      </button>
      <button type="button" (click)="dialog.close(true)">
        {{ data.confirmLabel }}
      </button>
    </kf-dialog-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Confirmation {
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly dialog = inject<DialogRef<true, Confirmation>>(DialogRef);
  protected readonly data = inject<ConfirmationQuestion>(DIALOG_DATA);
}

/** Returns a function that asks the User and resolves to whether they confirmed. Closing the dialog is a no. */
export function injectConfirm(): (
  question: ConfirmationQuestion,
  until?: AbortSignal,
) => Promise<boolean> {
  const openDialog = injectOpenDialog();
  return async (question, until) =>
    (await openDialog<true, ConfirmationQuestion, Confirmation>(
      Confirmation,
      question,
      until,
    )) ?? false;
}
