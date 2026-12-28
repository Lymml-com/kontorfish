import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  DialogLayout,
  injectOpenDialog,
  injectTranslate,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';

/** Which transactions a change to a recurring transaction applies to: those still to come, or the existing ones too. */
export type ApplyToChoice = 'future' | 'all';

export interface ApplyToQuestion {
  /** How many existing transactions the change could apply to. */
  transactionCount: number;
  /** Whether an Account as the other side is added, replaced or removed, which only ever applies to future transactions. */
  changesOtherAccount: boolean;
}

/** Asks which transactions a change applies to. Open it with `injectAskApplyTo`. */
@Component({
  selector: 'kf-apply-to-dialog',
  imports: [DialogLayout],
  template: `
    <kf-dialog-layout [question]="t('applyTo.title')">
      <p>
        {{
          t(count === 1 ? 'applyTo.existing.one' : 'applyTo.existing.many', {
            count,
          })
        }}
      </p>
      <p>{{ t('applyTo.warning') }}</p>
      @if (question.changesOtherAccount) {
        <p>{{ t('applyTo.otherAccount') }}</p>
      }
      <button type="button" (click)="dialog.close('future')">
        {{ t('applyTo.future') }}
      </button>
      <button type="button" (click)="dialog.close('all')">
        {{ t('applyTo.all') }}
      </button>
      <button type="button" (click)="dialog.close()">
        {{ shared('cancel') }}
      </button>
    </kf-dialog-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApplyToDialog {
  protected readonly t = injectTranslate(recurringTransactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly dialog =
    inject<DialogRef<ApplyToChoice, ApplyToDialog>>(DialogRef);
  protected readonly question = inject<ApplyToQuestion>(DIALOG_DATA);
  protected readonly count = this.question.transactionCount;
}

/** Returns a function that asks the User and resolves to their choice, or to `undefined` if they close the dialog. */
export function injectAskApplyTo(): (
  question: ApplyToQuestion,
) => Promise<ApplyToChoice | undefined> {
  const openDialog = injectOpenDialog();
  return (question) =>
    openDialog<ApplyToChoice, ApplyToQuestion, ApplyToDialog>(
      ApplyToDialog,
      question,
    );
}
