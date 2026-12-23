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
  MONEY_FORMAT,
} from '@kontorfish/shared/data-access';
import { TransactionsStore } from '@kontorfish/transactions/data-access';
import { AccountTransactions, Unavailable } from '@kontorfish/transactions/ui';
import { openForEachAddress } from '../page';

@Component({
  selector: 'kf-account-page',
  imports: [AccountTransactions, Unavailable],
  template: `
    @if (store.account(); as account) {
      <kf-account-transactions
        [account]="account"
        [upcoming]="store.upcoming()"
        [moreUpcoming]="store.moreUpcoming()"
        [transactions]="store.transactions()"
        [moreTransactions]="store.moreTransactions()"
        [format]="format"
        [dateFormat]="dateFormat"
        (showMore)="store.loadMore($event)"
      />
    } @else {
      <kf-unavailable
        item="account"
        [status]="store.status()"
        (retry)="load()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountPage {
  protected readonly store = inject(TransactionsStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  private readonly route = inject(ActivatedRoute);

  constructor() {
    // The store outlives this page, so each visit loads the Account again.
    openForEachAddress(() => this.load());
    inject(DestroyRef).onDestroy(() => this.store.unload());
    answerNotFoundWhen(() => this.store.status() === 'missing');
  }

  protected load(): void {
    this.store.load(this.route.snapshot.params['accountId']);
  }
}
