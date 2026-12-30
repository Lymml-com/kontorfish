import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  OpenedRecurringTransaction,
  RecurringTransactionChanges,
  RecurringTransactionsStore,
} from '@kontorfish/recurring-transactions/data-access';
import {
  injectAskApplyTo,
  RecurringTransactionForm,
  RecurringTransactionFormValue,
  RecurringTransactionUnavailable,
} from '@kontorfish/recurring-transactions/ui';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  injectReturnAfter,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import { recurringTransactionAddress } from '../page';

@Component({
  selector: 'kf-edit-recurring-transaction-page',
  imports: [RecurringTransactionForm, RecurringTransactionUnavailable],
  template: `
    @if (store.opened(); as recurringTransaction) {
      <kf-recurring-transaction-form
        [accounts]="store.openedAccounts()"
        [payees]="store.payees()"
        [recurringTransaction]="recurringTransaction"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo()"
        (submitted)="save(recurringTransaction, $event)"
      />
    } @else {
      <kf-recurring-transaction-unavailable
        [status]="store.openedStatus()"
        (retry)="open()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditRecurringTransactionPage {
  protected readonly store = inject(RecurringTransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  private readonly askApplyTo = injectAskApplyTo();
  private readonly route = inject(ActivatedRoute);
  private readonly return = injectReturnAfter();
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
  }

  protected open(): void {
    this.store.openRecurringTransaction(
      this.route.snapshot.params['recurringTransactionId'],
    );
  }

  protected returnTo(): string {
    return recurringTransactionAddress(
      this.route.snapshot.params['recurringTransactionId'],
    );
  }

  protected save(
    opened: OpenedRecurringTransaction,
    { date, ...changes }: RecurringTransactionFormValue,
  ): Promise<void> {
    const { id, version } = opened;
    return this.return(
      this.edit(opened, { ...changes, nextDate: date, version }),
      this.returnTo(),
      () => this.isStillOpen(id),
    );
  }

  /** Resolves to whether the changes were saved, which they aren't if the User closes the question. */
  private async edit(
    opened: OpenedRecurringTransaction,
    changes: RecurringTransactionChanges,
  ): Promise<boolean> {
    const { id, otherAccount } = opened;
    const result = await this.store.edit(id, changes);
    if (typeof result === 'boolean') return result;
    if (!this.isStillOpen(id)) return false;

    const applyTo = await this.askApplyTo({
      transactionCount: result.transactionCount,
      changesOtherAccount: otherAccount?.id !== changes.otherAccountId,
    });
    return applyTo && this.isStillOpen(id)
      ? this.edit(opened, { ...changes, applyTo })
      : false;
  }

  private isStillOpen(id: string): boolean {
    return !this.destroyRef.destroyed && this.store.opened()?.id === id;
  }
}
