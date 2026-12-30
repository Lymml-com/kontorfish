/** The address of the list of recurring transactions. */
export const listAddress = '/recurring-transactions';

/** The address of a recurring transaction's details. The ID may come from the page's own address. */
export function recurringTransactionAddress(id: string): string {
  return `${listAddress}/${encodeURIComponent(id)}`;
}
