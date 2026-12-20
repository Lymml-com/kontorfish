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
  /** In the currency's minor unit. */
  balance: number;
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

  protected readonly totals = computed(() =>
    totalPerCurrency(this.accounts().map(balanceOf)),
  );
  protected readonly balanceOf = balanceOf;

  protected show(money: Money): string {
    return formatMoney(money, this.format());
  }
}

function balanceOf({ balance, currency }: AccountView): Money {
  return { amount: balance, currency };
}
