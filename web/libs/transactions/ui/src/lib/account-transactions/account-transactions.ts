import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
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

/** An Account with its balances and its transactions. */
@Component({
  selector: 'kf-account-transactions',
  imports: [RouterLink, TransactionList],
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
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();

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
