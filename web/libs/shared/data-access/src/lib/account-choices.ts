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

interface AccountInCurrency {
  id: string;
  name: string;
  currency: string;
}

/**
 * The Accounts that something saved and, if it is a transfer, its other side can belong to: those with its currency.
 */
export function choicesForSaved(
  {
    account,
    otherAccount,
  }: {
    account: AccountInCurrency;
    otherAccount: Omit<AccountInCurrency, 'currency'> | null;
  },
  accounts: readonly AccountInCurrency[],
): AccountInCurrency[] {
  const choices = choicesInCurrencyOf(account, accounts);
  // Without the other side's own, the form couldn't show it, and saving would end the transfer.
  return otherAccount
    ? choicesInCurrencyOf(
        { ...otherAccount, currency: account.currency },
        choices,
      )
    : choices;
}
