import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import {
  RecurringTransactionChanges,
  RecurringTransactionsStore,
  ShownRecurringTransaction,
} from '@kontorfish/recurring-transactions/data-access';
import {
  injectAskApplyTo,
  RecurringTransactionForm,
  RecurringTransactionFormValue,
  recurringTransactionsTranslations,
} from '@kontorfish/recurring-transactions/ui';
import { DATE_FORMAT, MONEY_FORMAT } from '@kontorfish/shared/data-access';
import { FormDialog, injectTranslate } from '@kontorfish/shared/ui';

/** The form for editing the recurring transaction that its page shows. Open it with `injectOpenFormDialog`. */
@Component({
  selector: 'kf-edit-recurring-transaction-dialog',
  imports: [FormDialog, RecurringTransactionForm],
  template: `
    <kf-form-dialog
      #dialog
      [heading]="t('editRecurringTransaction')"
      [description]="recurringTransaction.title"
      [status]="store.formStatus()"
      [saving]="store.saving()"
      (retry)="store.openForm()"
    >
      @if (store.formStatus() === 'loaded') {
        <kf-recurring-transaction-form
          [accounts]="accounts()"
          [payees]="store.payees()"
          [recurringTransaction]="recurringTransaction"
          [errors]="store.errors()"
          [format]="format"
          [dateFormat]="dateFormat"
          [saving]="store.saving()"
          (submitted)="save($event)"
          (cancelled)="dialog.cancel()"
        />
      }
    </kf-form-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditRecurringTransactionDialog {
  protected readonly store = inject(RecurringTransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly t = injectTranslate(recurringTransactionsTranslations);
  /**
   * As it was when the dialog was opened, even if the page behind loads a newer state: saving on top of that one would
   * overwrite a change that the User hasn't seen.
   */
  protected readonly recurringTransaction =
    inject<ShownRecurringTransaction>(DIALOG_DATA);
  protected readonly accounts = computed(() =>
    this.store.accountsFor(this.recurringTransaction),
  );
  private readonly askApplyTo = injectAskApplyTo();
  private readonly dialog = inject(DialogRef);

  constructor() {
    this.store.openForm();
  }

  protected async save({
    date,
    ...changes
  }: RecurringTransactionFormValue): Promise<void> {
    const { version } = this.recurringTransaction;
    const isSaved = await this.edit({ ...changes, nextDate: date, version });
    if (isSaved) this.dialog.close();
  }

  /** Resolves to whether the changes were saved, which they aren't if the User closes the question. */
  private async edit(changes: RecurringTransactionChanges): Promise<boolean> {
    const { id, otherAccount } = this.recurringTransaction;
    const result = await this.store.edit(id, changes);
    if (typeof result === 'boolean') return result;

    // Without an answer also if the dialog was closed in the meantime, by leaving the page.
    const applyTo = await this.askApplyTo({
      transactionCount: result.transactionCount,
      changesOtherAccount: otherAccount?.id !== changes.otherAccountId,
    });
    return applyTo ? this.edit({ ...changes, applyTo }) : false;
  }
}
