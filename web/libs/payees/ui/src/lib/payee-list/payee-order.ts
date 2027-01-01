/** What the list can be sorted by, in the order of its columns. */
export const payeeColumns = [
  'name',
  'expenses',
  'income',
  'difference',
  'transactions',
] as const;

export type PayeeColumn = (typeof payeeColumns)[number];

export interface PayeeOrder {
  column: PayeeColumn;
  descending: boolean;
}

/** What the order depends on. */
export interface SortedPayee {
  name: string;
  /** One for each currency. Amounts in different currencies can't be compared, so only the first one counts (ADR 0003). */
  totals: readonly { expenses: number; income: number }[];
  /** How many transactions the totals count. */
  countedTransactions: number;
}

/** Those that the User spent the most on come first. */
export const initialOrder: PayeeOrder = {
  column: 'difference',
  descending: false,
};

/** Sorts by the column, starting with what is usually looked for, or reverses the order if it is already sorted by it. */
export function orderAfterChoosing(
  column: PayeeColumn,
  current: PayeeOrder,
): PayeeOrder {
  return {
    column,
    descending:
      column === current.column
        ? !current.descending
        : column !== 'name' && column !== 'difference',
  };
}

function valueIn(
  column: Exclude<PayeeColumn, 'name'>,
  { totals, countedTransactions }: SortedPayee,
): number {
  const { expenses = 0, income = 0 } = totals[0] ?? {};
  switch (column) {
    case 'expenses':
      return expenses;
    case 'income':
      return income;
    case 'difference':
      return income - expenses;
    case 'transactions':
      return countedTransactions;
  }
}

/**
 * Compares two payees for this order. In any order but the one by name, those without transactions come last. Equal ones
 * are always sorted by name from A to Z.
 */
export function comparePayees(
  { column, descending }: PayeeOrder,
  byName: (a: string, b: string) => number,
): (a: SortedPayee, b: SortedPayee) => number {
  const direction = descending ? -1 : 1;
  return (a, b) => {
    const names = byName(a.name, b.name);
    if (column === 'name') return direction * names;
    return (
      Number(a.countedTransactions === 0) -
        Number(b.countedTransactions === 0) ||
      direction * (valueIn(column, a) - valueIn(column, b)) ||
      names
    );
  };
}
