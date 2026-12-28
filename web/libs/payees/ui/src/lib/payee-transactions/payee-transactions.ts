import { NgTemplateOutlet } from '@angular/common';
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
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

export interface PayeeTransactionView {
  id: string;
  /** A calendar day, such as `2026-12-31`. */
  date: string;
  /** In the minor unit of the Account's currency, negative for an expense. */
  amount: number;
  title: string | null;
  account: { id: string; name: string; currency: string };
  /** The recurring transaction that created it, if any. */
  recurringTransactionId: string | null;
}

/** Whether a section has more to load: `none` once everything is shown. */
export type MorePayeeTransactionsView =
  'none' | 'available' | 'loading' | 'failed';

/** A payee's transactions from all Accounts, which each section shows in parts. Each leads to its form. */
@Component({
  selector: 'kf-payee-transactions',
  imports: [NgTemplateOutlet, RouterLink],
  templateUrl: './payee-transactions.html',
  styleUrl: './payee-transactions.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeTransactions {
  /** The nearest first. */
  readonly upcoming = input.required<readonly PayeeTransactionView[]>();
  /** Those up to today, the newest first. */
  readonly transactions = input.required<readonly PayeeTransactionView[]>();
  readonly moreUpcoming = input<MorePayeeTransactionsView>('none');
  readonly moreTransactions = input<MorePayeeTransactionsView>('none');
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  /** The User asks for the next part of a section, also after loading it failed. */
  readonly showMore = output<'upcoming' | 'transactions'>();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);

  protected day({ date }: PayeeTransactionView): string {
    return formatDay(date, this.dateFormat());
  }

  protected amount({ amount, account }: PayeeTransactionView): string {
    return formatMoney({ amount, currency: account.currency }, this.format());
  }
}
