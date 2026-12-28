import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  DateFormat,
  formatDay,
  formatMoney,
  injectFormatInterval,
  injectTranslate,
  Interval,
  MoneyFormat,
  sharedTranslations,
} from '@kontorfish/shared/ui';

export interface PayeeRecurringTransactionView extends Interval {
  id: string;
  account: { name: string; currency: string };
  /** In the currency's minor unit, negative for an expense. */
  amount: number;
  title: string;
  /** A calendar day, such as `2026-12-31`. Not shown if it has ended. */
  nextDate: string;
  endDate: string | null;
  isEnded: boolean;
}

/** The recurring transactions that name a payee, in the order given. Shows nothing if there are none. */
@Component({
  selector: 'kf-payee-recurring-transactions',
  imports: [RouterLink],
  templateUrl: './payee-recurring-transactions.html',
  styleUrl: './payee-recurring-transactions.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeRecurringTransactions {
  readonly recurringTransactions =
    input.required<readonly PayeeRecurringTransactionView[]>();
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();

  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly interval = injectFormatInterval();

  protected amount({ amount, account }: PayeeRecurringTransactionView): string {
    return formatMoney({ amount, currency: account.currency }, this.format());
  }

  protected day(day: string): string {
    return formatDay(day, this.dateFormat());
  }
}
