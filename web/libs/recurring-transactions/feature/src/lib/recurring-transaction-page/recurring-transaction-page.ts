import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  RecurringTransactionPageStore,
  ShownRecurringTransaction,
} from '@kontorfish/recurring-transactions/data-access';
import {
  RecurringTransactionDetails,
  RecurringTransactionUnavailable,
} from '@kontorfish/recurring-transactions/ui';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  injectReturnAfter,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import { listAddress } from '../page';

@Component({
  selector: 'kf-recurring-transaction-page',
  imports: [RecurringTransactionDetails, RecurringTransactionUnavailable],
  template: `
    @if (store.recurringTransaction(); as recurringTransaction) {
      <kf-recurring-transaction-details
        [recurringTransaction]="recurringTransaction"
        [format]="format"
        [dateFormat]="dateFormat"
        [error]="store.deletionError()"
        [busy]="store.busy()"
        (deleted)="delete(recurringTransaction)"
      />
    } @else {
      <kf-recurring-transaction-unavailable
        [status]="store.status()"
        (retry)="store.reload()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringTransactionPage {
  protected readonly store = inject(RecurringTransactionPageStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  private readonly return = injectReturnAfter();

  constructor() {
    const route = inject(ActivatedRoute);
    // The store outlives this page, so each visit loads the recurring transaction again.
    openForEachAddress(() =>
      this.store.load(route.snapshot.params['recurringTransactionId']),
    );
    inject(DestroyRef).onDestroy(() => this.store.unload());
    answerNotFoundWhen(() => this.store.status() === 'missing');
  }

  protected delete(
    recurringTransaction: ShownRecurringTransaction,
  ): Promise<void> {
    return this.return(
      this.store.delete(recurringTransaction),
      listAddress,
      () => this.store.recurringTransaction()?.id === recurringTransaction.id,
    );
  }
}
