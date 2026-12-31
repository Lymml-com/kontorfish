import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { RecurringTransactionListStore } from '@kontorfish/recurring-transactions/data-access';
import { RecurringTransactionList } from '@kontorfish/recurring-transactions/ui';
import { DATE_FORMAT, MONEY_FORMAT } from '@kontorfish/shared/data-access';

@Component({
  selector: 'kf-recurring-transactions-page',
  imports: [RecurringTransactionList],
  template: `
    <kf-recurring-transaction-list
      [status]="store.status()"
      [recurringTransactions]="store.recurringTransactions()"
      [format]="format"
      [dateFormat]="dateFormat"
      (retry)="store.load()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringTransactionsPage {
  protected readonly store = inject(RecurringTransactionListStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);

  constructor() {
    // The store outlives this page, so each visit loads the list again.
    this.store.load();
    inject(DestroyRef).onDestroy(() => this.store.unload());
  }
}
