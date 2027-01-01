import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  formatMoney,
  injectTranslate,
  MoneyFormat,
  nameKey,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';
import {
  comparePayees,
  initialOrder,
  orderAfterChoosing,
  PayeeColumn,
  payeeColumns,
} from './payee-order';

export interface PayeeView {
  id: string;
  name: string;
  /**
   * What went to the payee and came from it in the period, in the currency's minor unit and without a sign: one for each
   * currency, and none if no transaction counts.
   */
  totals: readonly { currency: string; expenses: number; income: number }[];
  /** How many transactions the totals count. */
  countedTransactions: number;
}

/**
 * The Workspace's payees with their totals in a period, which can be sorted and filtered by name, or why there are none to
 * see. The field for the period, given as content, is above them.
 */
@Component({
  selector: 'kf-payee-list',
  imports: [RouterLink],
  templateUrl: './payee-list.html',
  styleUrl: './payee-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeList {
  readonly status = input.required<'loading' | 'failed' | 'loaded'>();
  readonly payees = input.required<readonly PayeeView[]>();
  /** The User's language, which decides how names are sorted. */
  readonly language = input.required<string>();
  readonly format = input.required<MoneyFormat>();
  readonly retry = output();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);

  protected readonly filter = signal('');
  protected readonly order = signal(initialOrder);
  protected readonly columns = payeeColumns;
  private readonly byName = computed(
    () => new Intl.Collator(this.language()).compare,
  );
  protected readonly shown = computed(() => {
    const search = nameKey(this.filter());
    return this.payees()
      .filter(({ name }) => nameKey(name).includes(search))
      .sort(comparePayees(this.order(), this.byName()))
      .map(({ id, name, totals, countedTransactions }) => ({
        id,
        name,
        totals: totals.map(({ currency, expenses, income }) => {
          const show = (amount: number) =>
            formatMoney({ amount, currency }, this.format());
          return {
            currency,
            expenses: show(expenses),
            income: show(income),
            difference: show(income - expenses),
          };
        }),
        countedTransactions,
      }));
  });

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    // The User may have typed before the app ran in the browser. While another period loads, there is no field.
    afterRenderEffect(() => {
      const field = this.field();
      if (field) this.filter.set(field.nativeElement.value);
    });
  }

  protected sortBy(column: PayeeColumn): void {
    this.order.update((current) => orderAfterChoosing(column, current));
  }

  protected heading(column: PayeeColumn): string {
    return column === 'name' || column === 'transactions'
      ? this.shared(column)
      : this.t(column);
  }
}
