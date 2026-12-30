import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  injectReturnAfter,
  injectToday,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import { injectOpenFormDialog } from '@kontorfish/shared/ui';
import {
  ShownTransaction,
  StartingBalanceStore,
  TransactionPageStore,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import {
  StartingBalanceDetails,
  TransactionDetails,
  Unavailable,
} from '@kontorfish/transactions/ui';
import { EditStartingBalanceDialog } from '../edit-starting-balance-dialog/edit-starting-balance-dialog';
import { EditTransactionDialog } from '../edit-transaction-dialog/edit-transaction-dialog';
import { accountAddress } from '../page';

@Component({
  selector: 'kf-transaction-page',
  imports: [StartingBalanceDetails, TransactionDetails, Unavailable],
  template: `
    @if (store.transaction(); as transaction) {
      @if (transaction.type === 'opening') {
        <kf-starting-balance-details
          [startingBalance]="transaction"
          [format]="format"
          [dateFormat]="dateFormat"
          [error]="store.deletionError()"
          [busy]="store.busy()"
          (edit)="edit(transaction)"
          (deleted)="delete(transaction)"
        />
      } @else {
        <kf-transaction-details
          [transaction]="transaction"
          [today]="today()"
          [format]="format"
          [dateFormat]="dateFormat"
          [error]="store.deletionError()"
          [busy]="store.busy()"
          (edit)="edit(transaction)"
          (deleted)="delete(transaction)"
        />
      }
    } @else {
      <kf-unavailable
        item="transaction"
        [status]="store.status()"
        (retry)="store.reload()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionPage {
  protected readonly store = inject(TransactionPageStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly today = injectToday();
  private readonly form = inject(TransactionsStore);
  private readonly startingBalanceForm = inject(StartingBalanceStore);
  private readonly openDialog = injectOpenFormDialog();
  private readonly return = injectReturnAfter();

  constructor() {
    const route = inject(ActivatedRoute);
    // The store outlives this page, so each visit loads the transaction again.
    openForEachAddress(() =>
      this.store.load(route.snapshot.params['transactionId']),
    );
    inject(DestroyRef).onDestroy(() => this.store.unload());
    answerNotFoundWhen(() => this.store.status() === 'missing');
  }

  protected async edit(transaction: ShownTransaction): Promise<void> {
    this.store.forgetDeletion();
    const isOpening = transaction.type === 'opening';
    await (isOpening
      ? this.openDialog(EditStartingBalanceDialog, transaction)
      : this.openDialog(EditTransactionDialog, transaction));
    const { errors } = isOpening ? this.startingBalanceForm : this.form;
    // It may have changed in the meantime, or been saved without an answer.
    if (errors().length > 0) this.store.reload();
  }

  protected delete(transaction: ShownTransaction): Promise<void> {
    return this.return(
      this.store.delete(transaction),
      accountAddress(transaction.account.id),
      () => this.store.transaction()?.id === transaction.id,
    );
  }
}
