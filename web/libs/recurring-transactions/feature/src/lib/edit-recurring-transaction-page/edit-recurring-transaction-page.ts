import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  OpenedRecurringTransaction,
  RecurringTransactionsStore,
} from '@kontorfish/recurring-transactions/data-access';
import {
  RecurringTransactionForm,
  RecurringTransactionFormValue,
  RecurringTransactionUnavailable,
} from '@kontorfish/recurring-transactions/ui';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  MONEY_FORMAT,
} from '@kontorfish/shared/data-access';

const listAddress = '/recurring-transactions';

@Component({
  selector: 'kf-edit-recurring-transaction-page',
  imports: [RecurringTransactionForm, RecurringTransactionUnavailable],
  template: `
    @if (store.opened(); as recurringTransaction) {
      <kf-recurring-transaction-form
        [accounts]="store.openedAccounts()"
        [recurringTransaction]="recurringTransaction"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo"
        (submitted)="save(recurringTransaction, $event)"
        (deleted)="delete(recurringTransaction.id)"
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
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // The router keeps the page when the User goes straight from one recurring transaction to another.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
  }

  protected open(): void {
    this.store.openRecurringTransaction(
      this.route.snapshot.params['recurringTransactionId'],
    );
  }

  protected save(
    { id, nextDate }: OpenedRecurringTransaction,
    { date, ...changes }: RecurringTransactionFormValue,
  ): Promise<void> {
    return this.returnAfter(
      id,
      this.store.edit(id, {
        ...changes,
        nextDate: date,
        shownNextDate: nextDate,
      }),
    );
  }

  protected delete(id: string): Promise<void> {
    return this.returnAfter(id, this.store.delete(id));
  }

  /** Goes to the list once it has succeeded, unless the User has moved on in the meantime. */
  private async returnAfter(
    id: string,
    succeeded: Promise<boolean>,
  ): Promise<void> {
    if (
      (await succeeded) &&
      !this.destroyRef.destroyed &&
      this.store.opened()?.id === id
    ) {
      await this.router.navigateByUrl(listAddress);
    }
  }
}
