import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { RecurringTransactionsStore } from '@kontorfish/recurring-transactions/data-access';
import {
  AccountsUnavailable,
  NoAccounts,
  RecurringTransactionForm,
  RecurringTransactionFormValue,
} from '@kontorfish/recurring-transactions/ui';
import {
  DATE_FORMAT,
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
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.store.openForm();
  }

  protected async create({
    accountId,
    date,
    ...recurringTransaction
  }: RecurringTransactionFormValue): Promise<void> {
    const created = await this.store.create(accountId, {
      ...recurringTransaction,
      firstDate: date,
    });
    // The User may have moved on to another page in the meantime.
    if (created && !this.destroyRef.destroyed) {
      await this.router.navigateByUrl(listAddress);
    }
  }
}
