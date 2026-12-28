import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  formatMoney,
  injectTranslate,
  MoneyFormat,
} from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

/** What went to a payee and came from it in one currency, both in its minor unit and without a sign. */
export interface PayeeTotalView {
  currency: string;
  expenses: number;
  income: number;
}

export interface PayeeOverviewView {
  id: string;
  name: string;
  /** One for each currency, and none if no transaction counts yet. */
  totals: readonly PayeeTotalView[];
}

/** A payee with its expenses and income, and below them the sections given as content. */
@Component({
  selector: 'kf-payee-overview',
  imports: [RouterLink],
  templateUrl: './payee-overview.html',
  styleUrl: './payee-overview.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeOverview {
  readonly payee = input.required<PayeeOverviewView>();
  readonly format = input.required<MoneyFormat>();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly totals = computed(() =>
    this.payee().totals.map(({ currency, expenses, income }) => {
      const show = (amount: number) =>
        formatMoney({ amount, currency }, this.format());
      return {
        currency,
        expenses: show(expenses),
        income: show(income),
        difference: expenses && income ? show(income - expenses) : null,
      };
    }),
  );
}
