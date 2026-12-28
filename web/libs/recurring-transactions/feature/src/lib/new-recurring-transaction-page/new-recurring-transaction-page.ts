import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RecurringTransactionsStore } from '@kontorfish/recurring-transactions/data-access';
import {
  AccountsUnavailable,
  NoAccounts,
  RecurringTransactionForm,
  RecurringTransactionFormValue,
} from '@kontorfish/recurring-transactions/ui';
import {
  DATE_FORMAT,
  injectReturnAfter,
  injectToday,
  MONEY_FORMAT,
} from '@kontorfish/shared/data-access';

const listAddress = '/recurring-transactions';

@Component({
  selector: 'kf-new-recurring-transaction-page',
  imports: [AccountsUnavailable, NoAccounts, RecurringTransactionForm],
  template: `
    @if (store.formStatus() === 'loaded') {
      @if (store.formAccounts().length > 0) {
        <kf-recurring-transaction-form
          [accounts]="store.formAccounts()"
          [payees]="store.payees()"
          [today]="today()"
          [errors]="store.errors()"
          [format]="format"
          [dateFormat]="dateFormat"
          [saving]="store.saving()"
          [returnTo]="returnTo"
          (submitted)="create($event)"
        />
      } @else {
        <kf-recurring-no-accounts />
      }
    } @else {
      <kf-recurring-accounts-unavailable
        [failed]="store.formStatus() === 'failed'"
        (retry)="store.openForm()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewRecurringTransactionPage {
  protected readonly store = inject(RecurringTransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly today = injectToday();
  protected readonly returnTo = listAddress;
  private readonly returnAfter = injectReturnAfter();

  constructor() {
    this.store.openForm();
  }

  protected create({
    accountId,
    date,
    ...recurringTransaction
  }: RecurringTransactionFormValue): Promise<void> {
    return this.returnAfter(
      this.store.create(accountId, {
        ...recurringTransaction,
        firstDate: date,
      }),
      listAddress,
    );
  }
}
