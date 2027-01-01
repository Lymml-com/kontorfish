import { formatMoney, MoneyFormat } from '@kontorfish/shared/ui';

/** What went to a payee and came from it in one currency, both in its minor unit and without a sign. */
export interface PayeeTotalView {
  currency: string;
  expenses: number;
  income: number;
}

/** The total and its difference as the User reads them. */
export function formatTotal(
  { currency, expenses, income }: PayeeTotalView,
  format: MoneyFormat,
) {
  const show = (amount: number) => formatMoney({ amount, currency }, format);
  return {
    currency,
    expenses: show(expenses),
    income: show(income),
    difference: show(income - expenses),
  };
}
