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
  /** In the currency's minor unit. */
  balance: number;
}

/** An Account with its balance and its transactions. */
@Component({
  selector: 'kf-account-transactions',
  imports: [RouterLink, TransactionList],
  templateUrl: './account-transactions.html',
  styleUrl: './account-transactions.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountTransactions {
  readonly account = input.required<AccountView>();
  readonly transactions = input.required<readonly TransactionView[]>();
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly balance = computed(() => {
    const { balance, currency } = this.account();
    return formatMoney({ amount: balance, currency }, this.format());
  });
}
