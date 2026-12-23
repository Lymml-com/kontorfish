import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  MONEY_FORMAT,
} from '@kontorfish/shared/data-access';
import {
  TransactionChanges,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import {
  TransactionForm,
  TransactionUnavailable,
} from '@kontorfish/transactions/ui';

@Component({
  selector: 'kf-edit-transaction-page',
  imports: [TransactionForm, TransactionUnavailable],
  template: `
    @if (store.opened(); as transaction) {
      <kf-transaction-form
        [accounts]="store.openedAccounts()"
        [accountId]="transaction.account.id"
        [transaction]="transaction"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo()"
        (submitted)="save(transaction.id, $event)"
        (deleted)="delete(transaction.id)"
      />
    } @else {
      <kf-transaction-unavailable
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
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // The router keeps this page when the User goes straight from one transaction's form to another's.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
  }

  protected open(): void {
    this.store.openTransaction(this.route.snapshot.params['transactionId']);
  }

  /** The page of the Account in whose list the User opened the transaction, also if it belongs to another one by now. */
  protected returnTo(): string {
    const { accountId } = this.route.snapshot.params;
    return `/accounts/${encodeURIComponent(accountId)}`;
  }

  protected save(id: string, changes: TransactionChanges): Promise<void> {
    return this.returnAfter(id, this.store.edit(id, changes));
  }

  protected delete(id: string): Promise<void> {
    return this.returnAfter(id, this.store.delete(id));
  }

  private async returnAfter(
    id: string,
    succeeded: Promise<boolean>,
  ): Promise<void> {
    // The User may have moved on to another page or transaction in the meantime.
    const isStillOpen = () =>
      !this.destroyRef.destroyed && this.store.opened()?.id === id;
    if ((await succeeded) && isStillOpen()) {
      await this.router.navigateByUrl(this.returnTo());
    }
  }
}
