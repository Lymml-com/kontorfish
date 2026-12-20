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
  injectToday,
  NewTransaction,
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import {
  AccountUnavailable,
  TransactionForm,
} from '@kontorfish/transactions/ui';

@Component({
  selector: 'kf-new-transaction-page',
  imports: [AccountUnavailable, TransactionForm],
  template: `
    @if (store.formAccount(); as account) {
      <kf-transaction-form
        [account]="account"
        [today]="today()"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo(account.id)"
        (submitted)="record(account.id, $event)"
      />
    } @else {
      <kf-account-unavailable [status]="store.formStatus()" (retry)="open()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewTransactionPage {
  protected readonly store = inject(TransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  protected readonly today = injectToday();
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // The router keeps this page when the User goes straight from one Account's form to another's.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.open());
    answerNotFoundWhen(() => this.store.formStatus() === 'missing');
  }

  protected open(): void {
    this.store.openForm(this.route.snapshot.params['accountId']);
  }

  /** The page the form was opened from. The form's own address says which, so it survives reloading the page. */
  protected returnTo(accountId: string): string {
    return `/accounts/${accountId}`;
  }

  protected async record(
    accountId: string,
    transaction: NewTransaction,
  ): Promise<void> {
    const recorded = await this.store.record(accountId, transaction);
    // The User may have moved on to another page or Account in the meantime.
    const isStillOpen =
      !this.destroyRef.destroyed && this.store.formAccount()?.id === accountId;
    if (recorded && isStillOpen) {
      await this.router.navigateByUrl(this.returnTo(accountId));
    }
  }
}
