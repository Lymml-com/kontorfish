import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  DialogLayout,
  injectOpenDialog,
  injectTranslate,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

/** The payee that disappears, and how much names it. */
export interface MergedPayeeView {
  name: string;
  transactionCount: number;
  recurringTransactionCount: number;
}

export interface MergeQuestion {
  payee: MergedPayeeView;
  /** The name of the payee that stays. */
  kept: string;
}

/** Asks before a payee is merged into another one. Open it with `injectConfirmMerge`. */
@Component({
  selector: 'kf-merge-confirmation',
  imports: [DialogLayout],
  template: `
    <kf-dialog-layout [question]="t('mergeQuestion', names)">
      <p>{{ t('mergeExplanation', names) }}</p>
      <ul>
        @if (payee.transactionCount; as count) {
          <li>
            {{
              t(
                count === 1 ? 'transactionCount.one' : 'transactionCount.many',
                { count }
              )
            }}
          </li>
        }
        @if (payee.recurringTransactionCount; as count) {
          <li>
            {{
              t(
                count === 1
                  ? 'recurringTransactionCount.one'
                  : 'recurringTransactionCount.many',
                { count }
              )
            }}
          </li>
        }
      </ul>
      <p>{{ t('mergeFinal') }}</p>
      <!-- First, because the dialog gives it the focus. -->
      <button type="button" (click)="dialog.close()">
        {{ shared('cancel') }}
      </button>
      <button type="button" (click)="dialog.close(true)">
        {{ t('merge') }}
      </button>
    </kf-dialog-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MergeConfirmation {
  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly dialog =
    inject<DialogRef<true, MergeConfirmation>>(DialogRef);
  private readonly data = inject<MergeQuestion>(DIALOG_DATA);
  protected readonly payee = this.data.payee;
  protected readonly names = { name: this.payee.name, kept: this.data.kept };
}

/** Returns a function that asks the User and resolves to whether they confirmed, like `injectConfirm`. */
export function injectConfirmMerge(): (
  question: MergeQuestion,
  until?: AbortSignal,
) => Promise<boolean> {
  const openDialog = injectOpenDialog();
  return async (question, until) =>
    (await openDialog<true, MergeQuestion, MergeConfirmation>(
      MergeConfirmation,
      question,
      until,
    )) ?? false;
}
