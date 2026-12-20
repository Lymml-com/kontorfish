import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { accountTypeLabels, AccountTypeView } from '../account-types';
import { formatMoney, Money, totalPerCurrency } from '../money';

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
  /** The language the amounts are formatted for. */
  readonly language = input.required<string>();
  readonly retry = output();

  protected readonly typeLabels = accountTypeLabels;
  protected readonly totals = computed(() =>
    totalPerCurrency(this.accounts().map(balanceOf)),
  );
  protected readonly balanceOf = balanceOf;

  protected format(money: Money): string {
    return formatMoney(money, this.language());
  }
}

function balanceOf({ balance, currency }: AccountView): Money {
  return { amount: balance, currency };
}
