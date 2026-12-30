/** The address of an Account's page. The ID may come from the page's own address. */
export function accountAddress(accountId: string): string {
  return `/accounts/${encodeURIComponent(accountId)}`;
}
