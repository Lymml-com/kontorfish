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
  TransactionsStore,
} from '@kontorfish/transactions/data-access';
import {
  Unavailable,
  NoAccounts,
  TransactionForm,
  TransactionFormValue,
} from '@kontorfish/transactions/ui';

/** The form for a new transaction, opened from the overview or, with its Account chosen, from an Account's page. */
@Component({
  selector: 'kf-new-transaction-page',
  imports: [Unavailable, NoAccounts, TransactionForm],
  template: `
    @if (store.formStatus() === 'loaded' && store.formAccounts().length > 0) {
      <kf-transaction-form
        [accounts]="store.formAccounts()"
        [accountId]="store.formAccount()?.id"
        [today]="today()"
        [errors]="store.errors()"
        [format]="format"
        [dateFormat]="dateFormat"
        [saving]="store.saving()"
        [returnTo]="returnTo()"
        (submitted)="record($event)"
      />
    } @else if (store.formStatus() === 'loaded') {
      <kf-no-accounts />
    } @else {
      <kf-unavailable
        item="account"
        [status]="store.formStatus()"
        (retry)="open()"
      />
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
  /** Counts the forms opened, so that saving one doesn't leave another. */
  private openings = 0;

  constructor() {
    // The router keeps this page when the User goes straight from one Account's form to another's.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.open());
    answerNotFoundWhen(() => this.store.formStatus() === 'missing');
  }

  protected open(): void {
    this.openings++;
    this.store.openForm(this.route.snapshot.params['accountId']);
  }

  /**
   * The page the form was opened from, also if another Account was chosen: the overview, or the Account's page. The
   * form's own address says which, so it survives reloading the page.
   */
  protected returnTo(): string {
    const { accountId } = this.route.snapshot.params;
    return accountId === undefined
      ? '/'
      : `/accounts/${encodeURIComponent(accountId)}`;
  }

  protected async record({
    accountId,
    ...transaction
  }: TransactionFormValue): Promise<void> {
    const opening = this.openings;
    const recorded = await this.store.record(accountId, transaction);
    // The User may have moved on to another page or form in the meantime.
    const isStillOpen = !this.destroyRef.destroyed && this.openings === opening;
    if (recorded && isStillOpen) {
      await this.router.navigateByUrl(this.returnTo());
    }
  }
}
