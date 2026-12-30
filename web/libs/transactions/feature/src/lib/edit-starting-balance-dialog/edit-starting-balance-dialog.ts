import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DATE_FORMAT, MONEY_FORMAT } from '@kontorfish/shared/data-access';
import { FormDialog, injectTranslate } from '@kontorfish/shared/ui';
import {
  OpeningTransaction,
  StartingBalanceStore,
} from '@kontorfish/transactions/data-access';
import {
  StartingBalanceForm,
  StartingBalanceFormValue,
  transactionsTranslations,
} from '@kontorfish/transactions/ui';

/** The form for correcting the starting balance that its page shows. Open it with `injectOpenFormDialog`. */
@Component({
  selector: 'kf-edit-starting-balance-dialog',
  imports: [FormDialog, StartingBalanceForm],
  template: `
    <kf-form-dialog
      #dialog
      [heading]="t('correctStartingBalance')"
      [description]="startingBalance.account.name"
      status="loaded"
      [saving]="store.saving()"
    >
      <kf-starting-balance-form
        [account]="startingBalance.account"
        [startingBalance]="startingBalance"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        (submitted)="save($event)"
        (cancelled)="dialog.cancel()"
      />
    </kf-form-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditStartingBalanceDialog {
  protected readonly store = inject(StartingBalanceStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly t = injectTranslate(transactionsTranslations);
  /** As it was when the dialog was opened, like in `EditTransactionDialog`. */
  protected readonly startingBalance = inject<OpeningTransaction>(DIALOG_DATA);
  private readonly dialog = inject(DialogRef);

  constructor() {
    this.store.openCorrection();
  }

  protected async save(value: StartingBalanceFormValue): Promise<void> {
    const { account, version } = this.startingBalance;
    const isSaved = await this.store.editStartingBalance(account.id, {
      ...value,
      version,
    });
    if (isSaved) this.dialog.close();
  }
}
