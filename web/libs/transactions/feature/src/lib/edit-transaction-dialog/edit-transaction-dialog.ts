import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { DATE_FORMAT, MONEY_FORMAT } from '@kontorfish/shared/data-access';
import { FormDialog, injectTranslate } from '@kontorfish/shared/ui';
import {
  OrdinaryTransaction,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import {
  TransactionForm,
  TransactionFormValue,
  transactionsTranslations,
} from '@kontorfish/transactions/ui';

/** The form for editing the transaction that its page shows. Open it with `injectOpenFormDialog`. */
@Component({
  selector: 'kf-edit-transaction-dialog',
  imports: [FormDialog, TransactionForm],
  template: `
    <kf-form-dialog
      #dialog
      [heading]="
        t(transaction.otherAccount ? 'editTransfer' : 'editTransaction')
      "
      [description]="transaction.title"
      [status]="store.formStatus()"
      [saving]="store.saving()"
      (retry)="store.openForm()"
    >
      @if (store.formStatus() === 'loaded') {
        <kf-transaction-form
          [accounts]="accounts()"
          [accountId]="transaction.account.id"
          [payees]="store.payees()"
          [transaction]="transaction"
          [recurringTransaction]="transaction.recurringTransaction"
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
export class EditTransactionDialog {
  protected readonly store = inject(TransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly t = injectTranslate(transactionsTranslations);
  /**
   * As it was when the dialog was opened, even if the page behind loads a newer state: saving on top of that one would
   * overwrite a change that the User hasn't seen.
   */
  protected readonly transaction = inject<OrdinaryTransaction>(DIALOG_DATA);
  protected readonly accounts = computed(() =>
    this.store.accountsFor(this.transaction),
  );
  private readonly dialog = inject(DialogRef);

  constructor() {
    this.store.openForm();
  }

  protected async save(value: TransactionFormValue): Promise<void> {
    const { id, version, otherVersion } = this.transaction;
    const isSaved = await this.store.edit(id, {
      ...value,
      version,
      otherVersion,
    });
    if (isSaved) this.dialog.close();
  }
}
