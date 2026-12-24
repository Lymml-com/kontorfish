/**
 * The Accounts that something in the Account `own` can belong to: those with its currency. None as long as `own` isn't
 * known.
 */
export function choicesInCurrencyOf<
  Account extends { id: string; currency: string },
>(own: Account | undefined, accounts: readonly Account[]): Account[] {
  if (!own) return [];
  const choices = accounts.filter(({ currency }) => currency === own.currency);
  // Without its own, a form would show another one, and saving would move it there.
  return choices.some(({ id }) => id === own.id) ? choices : [own, ...choices];
}
