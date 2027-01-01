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
  MoneyFormat,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

/** What went to a payee and came from it in one currency, both in its minor unit and without a sign. */
export interface PayeeTotalView {
  currency: string;
  expenses: number;
  income: number;
}

export interface PayeeOverviewView {
  /** `null` for the unknown payee, which can't be edited. */
  id: string | null;
  /** `null` for the unknown payee. */
  name: string | null;
  /** For the unknown payee, `false` if no expense, income or recurring one lacks a payee, whatever the period. */
  exists?: boolean;
  /** One for each currency, and none if no transaction counts. Missing until those of the period are loaded. */
  totals?: readonly PayeeTotalView[];
}

/**
 * A payee, or the unknown one, with its expenses and income in a period. The field for the period, given as content, is above them, and other
 * content is below.
 */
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
  /** Whether the period covers all time, so that there is nothing outside of it. */
  readonly allTime = input(false);
  /** Whether the totals couldn't be loaded. */
  readonly failed = input(false);
  /** The User wants to see all time, because nothing counts in the period. */
  readonly showAllTime = output();
  readonly retry = output();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly isUnknown = computed(() => this.payee().id === null);
  protected readonly totals = computed(() =>
    this.payee().totals?.map(({ currency, expenses, income }) => {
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
