import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PayeePageStore } from '@kontorfish/payees/data-access';
import {
  PayeeOverview,
  PayeeRecurringTransactions,
  PayeeTransactions,
  PayeeUnavailable,
} from '@kontorfish/payees/ui';
import {
  answerNotFoundWhen,
  DATE_FORMAT,
  injectPagePeriod,
  MONEY_FORMAT,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import { PeriodField } from '@kontorfish/shared/ui';

/** The page of a payee or, if its address has no ID, of the unknown payee. */
@Component({
  selector: 'kf-payee-page',
  imports: [
    PayeeOverview,
    PayeeRecurringTransactions,
    PayeeTransactions,
    PayeeUnavailable,
    PeriodField,
  ],
  template: `
    @if (store.named(); as named) {
      <kf-payee-overview
        [payee]="store.payee() ?? named"
        [format]="format"
        [allTime]="pagePeriod.period() === 'allTime'"
        [failed]="store.status() === 'failed'"
        (showAllTime)="showAllTime()"
        (retry)="store.retry()"
      >
        <kf-period-field
          [period]="pagePeriod.period()"
          [days]="store.days()"
          [dateFormat]="dateFormat"
          [today]="pagePeriod.today()"
          [neighbours]="pagePeriod.neighbours()"
          (chosen)="pagePeriod.choose($event)"
        />
        @if (store.payee(); as payee) {
          <kf-payee-recurring-transactions
            [recurringTransactions]="payee.recurringTransactions"
            [format]="format"
            [dateFormat]="dateFormat"
          />
          <kf-payee-transactions
            [upcoming]="store.upcoming()"
            [moreUpcoming]="store.moreUpcoming()"
            [transactions]="store.transactions()"
            [moreTransactions]="store.moreTransactions()"
            [format]="format"
            [dateFormat]="dateFormat"
            (showMore)="store.loadMore($event)"
          />
        }
      </kf-payee-overview>
    } @else {
      <kf-payee-unavailable
        page="payee"
        [status]="store.status()"
        (retry)="store.retry()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeePage {
  protected readonly store = inject(PayeePageStore);
  protected readonly format = inject(MONEY_FORMAT);
  protected readonly dateFormat = inject(DATE_FORMAT);
  private readonly route = inject(ActivatedRoute);
  protected readonly pagePeriod = injectPagePeriod();
  private readonly periodField = viewChild(PeriodField);

  constructor() {
    // The store outlives this page, so each visit loads the payee again.
    openForEachAddress(() => this.load());
    inject(DestroyRef).onDestroy(() => this.store.unload());
    answerNotFoundWhen(() => this.store.status() === 'missing');
  }

  /** The button for it disappears, so the focus goes to the field that shows what was chosen. */
  protected showAllTime(): void {
    this.periodField()?.focus();
    void this.pagePeriod.choose('allTime');
  }

  private load(): void {
    this.store.load(
      this.route.snapshot.params['payeeId'] ?? null,
      this.pagePeriod.period,
    );
  }
}
