import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  DateFormat,
  formatMoney,
  injectTranslate,
  MoneyFormat,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import {
  TransactionList,
  TransactionView,
} from '../transaction-list/transaction-list';
import { transactionsTranslations } from '../translations/transactions.translations';

export interface AccountView {
  id: string;
  name: string;
  currency: string;
  /** What counts up to today, in the currency's minor unit. */
  balance: number;
  /** Including the upcoming transactions, or `null` if there are none. */
  projectedBalance: number | null;
  /** Without one, it started at zero. */
  hasStartingBalance: boolean;
}

/** Whether a section has more to load: `none` once everything is shown. */
export type MoreView = 'none' | 'available' | 'loading' | 'failed';

/** An Account with its balances and its transactions, which each section shows in parts. */
@Component({
  selector: 'kf-account-transactions',
  imports: [NgTemplateOutlet, RouterLink, TransactionList],
  templateUrl: './account-transactions.html',
  styleUrl: './account-transactions.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountTransactions {
  readonly account = input.required<AccountView>();
  /** The nearest first. */
  readonly upcoming = input.required<readonly TransactionView[]>();
  /** Those up to today, the newest first. */
  readonly transactions = input.required<readonly TransactionView[]>();
  readonly moreUpcoming = input<MoreView>('none');
  readonly moreTransactions = input<MoreView>('none');
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  /** The User asks for the next part of a section, also after loading it failed. */
  readonly showMore = output<'upcoming' | 'transactions'>();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly isEmpty = computed(
    () => this.upcoming().length + this.transactions().length === 0,
  );

  protected show(amount: number): string {
    const { currency } = this.account();
    return formatMoney({ amount, currency }, this.format());
  }
}
