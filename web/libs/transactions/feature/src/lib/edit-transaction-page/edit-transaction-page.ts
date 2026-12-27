import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  injectReturnAfter,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import {
  OpenedTransaction,
  TransactionChanges,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import {
  TransactionForm,
  TransferDetails,
  Unavailable,
} from '@kontorfish/transactions/ui';
import { accountAddress } from '../page';

@Component({
  selector: 'kf-edit-transaction-page',
  imports: [TransactionForm, TransferDetails, Unavailable],
  template: `
    @if (transfer(); as transfer) {
      <kf-transfer-details
        [transfer]="transfer"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo()"
        (deleted)="delete(transfer)"
      />
    } @else if (store.opened(); as transaction) {
      <kf-transaction-form
        [accounts]="store.openedAccounts()"
        [accountId]="transaction.account.id"
        [transaction]="transaction"
        [recurringTransaction]="transaction.recurringTransaction"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo()"
        (submitted)="
          save(transaction.id, { ...$event, version: transaction.version })
        "
        (deleted)="delete(transaction)"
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

  /** The opened transaction if it is one side of a transfer. */
  protected readonly transfer = computed(() => {
    const opened = this.store.opened();
    return opened?.otherAccount
      ? { ...opened, otherAccount: opened.otherAccount }
      : undefined;
  });

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
  }

  protected open(): void {
    const { accountId, transactionId } = this.route.snapshot.params;
    this.store.openTransaction(accountId, transactionId);
  }

  /** The page of the Account in whose list the User opened the transaction, also if it belongs to another one by now. */
  protected returnTo(): string {
    return accountAddress(this.route.snapshot.params['accountId']);
  }

  protected save(id: string, changes: TransactionChanges): Promise<void> {
    return this.returnAfter(id, this.store.edit(id, changes));
  }

  protected delete({
    id,
    version,
    otherVersion,
  }: OpenedTransaction): Promise<void> {
    return this.returnAfter(id, this.store.delete(id, version, otherVersion));
  }

  private returnAfter(id: string, succeeded: Promise<boolean>): Promise<void> {
    return this.return(
      succeeded,
      this.returnTo(),
      () => this.store.opened()?.id === id,
    );
  }
}
