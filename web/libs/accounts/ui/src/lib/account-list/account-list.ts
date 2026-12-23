import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  formatMoney,
  injectTranslate,
  Money,
  MoneyFormat,
  sharedTranslations,
  totalPerCurrency,
} from '@kontorfish/shared/ui';
import { AccountTypeView } from '../account-types';
import { accountsTranslations } from '../translations/accounts.translations';

export interface AccountView {
  id: string;
  name: string;
  type: AccountTypeView;
  currency: string;
  /** What counts up to today, in the currency's minor unit. */
  balance: number;
  /** Including the upcoming transactions, or `null` if there are none. */
  projectedBalance: number | null;
}

/** The User's Accounts in the order given, or why there are none to see. */
@Component({
  selector: 'kf-account-list',
  imports: [RouterLink],
  templateUrl: './account-list.html',
  styleUrl: './account-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountList {
  readonly status = input.required<'loading' | 'failed' | 'loaded'>();
  readonly accounts = input.required<readonly AccountView[]>();
  readonly format = input.required<MoneyFormat>();
  readonly retry = output();

  protected readonly t = injectTranslate(accountsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);

  /** Whether any Account has a projected balance, which then gets a column. */
  protected readonly hasProjected = computed(() =>
    this.accounts().some(isProjected),
  );
  protected readonly totals = computed(() => {
    const accounts = this.accounts();
    const projected = new Map(
      totalPerCurrency(accounts.map(projectedBalanceOf)).map((total) => [
        total.currency,
        total,
      ]),
    );
    return totalPerCurrency(accounts.map(balanceOf)).map((balance) => {
      const { currency } = balance;
      const hasProjected = accounts.some(
        (account) => account.currency === currency && isProjected(account),
      );
      return {
        currency,
        balance,
        projected: hasProjected ? projected.get(currency) : undefined,
      };
    });
  });
  protected readonly balanceOf = balanceOf;
  protected readonly projectedBalanceOf = projectedBalanceOf;
  protected readonly isProjected = isProjected;

  protected show(money: Money): string {
    return formatMoney(money, this.format());
  }
}

function balanceOf({ balance, currency }: AccountView): Money {
  return { amount: balance, currency };
}

function isProjected({ projectedBalance }: AccountView): boolean {
  return projectedBalance !== null;
}

/** The same as the balance if there are no upcoming transactions. */
function projectedBalanceOf(account: AccountView): Money {
  return {
    amount: account.projectedBalance ?? account.balance,
    currency: account.currency,
  };
}
