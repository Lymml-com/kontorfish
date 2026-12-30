import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  injectReturnAfter,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import {
  TransactionChanges,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import { TransactionForm, Unavailable } from '@kontorfish/transactions/ui';
import { transactionAddress } from '../page';

@Component({
  selector: 'kf-edit-transaction-page',
  imports: [TransactionForm, Unavailable],
  template: `
    @if (store.opened(); as transaction) {
      <kf-transaction-form
        [accounts]="store.openedAccounts()"
        [accountId]="transaction.account.id"
        [payees]="store.payees()"
        [transaction]="transaction"
        [recurringTransaction]="transaction.recurringTransaction"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo()"
        (submitted)="
          save(transaction.id, {
            ...$event,
            version: transaction.version,
            otherVersion: transaction.otherVersion,
          })
        "
      />
    } @else {
      <kf-unavailable
        item="transaction"
        [status]="store.openedStatus()"
        (retry)="open()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditTransactionPage {
  protected readonly store = inject(TransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  private readonly route = inject(ActivatedRoute);
  private readonly return = injectReturnAfter();

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
  }

  protected open(): void {
    const { accountId, transactionId } = this.route.snapshot.params;
    this.store.openTransaction(accountId, transactionId);
  }

  protected returnTo(): string {
    return transactionAddress(this.route.snapshot.params['transactionId']);
  }

  protected save(id: string, changes: TransactionChanges): Promise<void> {
    return this.return(
      this.store.edit(id, changes),
      this.returnTo(),
      () => this.store.opened()?.id === id,
    );
  }
}
