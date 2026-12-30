/** The address of a transaction's details. The ID may come from the page's own address. */
export function transactionAddress(id: string): string {
  return `/transactions/${encodeURIComponent(id)}`;
}

/** The address of an Account's page. The ID may come from the page's own address. */
export function accountAddress(accountId: string): string {
  return `/accounts/${encodeURIComponent(accountId)}`;
}
