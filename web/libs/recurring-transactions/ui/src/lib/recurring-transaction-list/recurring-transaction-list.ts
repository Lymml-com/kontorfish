import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  DateFormat,
  formatDay,
  formatMoney,
  injectTranslate,
  MoneyFormat,
  OtherAccount,
  OtherAccountView,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { IntervalUnitView } from '../interval-unit';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';

export interface RecurringTransactionView {
  id: string;
  account: { name: string; currency: string };
  /** In the currency's minor unit, negative for an expense. */
  amount: number;
  title: string;
  payee: string | null;
  /** If it creates transfers, where the money goes to or, if the amount is positive, comes from. */
  otherAccount: OtherAccountView | null;
  intervalCount: number;
  intervalUnit: IntervalUnitView;
  /** A calendar day, such as `2026-12-31`. Not shown if it has ended. */
  nextDate: string;
  endDate: string | null;
  isEnded: boolean;
}

/** The User's recurring transactions in the order given, or why there are none to see. */
@Component({
  selector: 'kf-recurring-transaction-list',
  imports: [OtherAccount, RouterLink],
  templateUrl: './recurring-transaction-list.html',
  styleUrl: './recurring-transaction-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringTransactionList {
  readonly status = input.required<'loading' | 'failed' | 'loaded'>();
  readonly recurringTransactions =
    input.required<readonly RecurringTransactionView[]>();
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  readonly retry = output();

  protected readonly t = injectTranslate(recurringTransactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);

  protected amount({ amount, account }: RecurringTransactionView): string {
    return formatMoney({ amount, currency: account.currency }, this.format());
  }

  protected interval({
    intervalCount: count,
    intervalUnit: unit,
  }: RecurringTransactionView): string {
    return count === 1
      ? this.t(`interval.${unit}.one`)
      : this.t(`interval.${unit}.many`, { count });
  }

  protected day(day: string): string {
    return formatDay(day, this.dateFormat());
  }
}
