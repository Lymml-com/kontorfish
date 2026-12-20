export type AccountTypeView =
  | 'checking'
  | 'savings'
  | 'creditCard'
  | 'cash'
  | 'other';

/** What the User reads for each type, in the order the form offers them. */
export const accountTypeLabels: Record<AccountTypeView, string> = {
  checking: 'Checking',
  savings: 'Savings',
  creditCard: 'Credit card',
  cash: 'Cash',
  other: 'Other',
};
