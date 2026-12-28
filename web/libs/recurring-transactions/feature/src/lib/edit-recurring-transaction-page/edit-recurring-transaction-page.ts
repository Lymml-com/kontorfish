import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  viewChild,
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

const listAddress = '/recurring-transactions';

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
        [returnTo]="returnTo"
        (submitted)="save(recurringTransaction, $event)"
        (deleted)="delete(recurringTransaction)"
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
  protected readonly returnTo = listAddress;
  private readonly askApplyTo = injectAskApplyTo();
  private readonly route = inject(ActivatedRoute);
  private readonly return = injectReturnAfter();
  private readonly destroyRef = inject(DestroyRef);
  private readonly form = viewChild(RecurringTransactionForm);

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
  }

  protected open(): void {
    this.store.openRecurringTransaction(
      this.route.snapshot.params['recurringTransactionId'],
    );
  }

  protected save(
    opened: OpenedRecurringTransaction,
    { date, ...changes }: RecurringTransactionFormValue,
  ): Promise<void> {
    const { id, version } = opened;
    return this.returnAfter(
      id,
      this.edit(opened, { ...changes, nextDate: date, version }),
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

    const applyTo = await this.askApplyTo(
      {
        transactionCount: result.transactionCount,
        changesOtherAccount: otherAccount?.id !== changes.otherAccountId,
      },
      () => this.form()?.focusSave(),
    );
    return applyTo && this.isStillOpen(id)
      ? this.edit(opened, { ...changes, applyTo })
      : false;
  }

  protected delete({ id, version }: OpenedRecurringTransaction): Promise<void> {
    return this.returnAfter(id, this.store.delete(id, version));
  }

  /** Goes to the list once it has succeeded, unless the User has moved on in the meantime. */
  private returnAfter(id: string, succeeded: Promise<boolean>): Promise<void> {
    return this.return(succeeded, listAddress, () => this.isStillOpen(id));
  }

  private isStillOpen(id: string): boolean {
    return !this.destroyRef.destroyed && this.store.opened()?.id === id;
  }
}
