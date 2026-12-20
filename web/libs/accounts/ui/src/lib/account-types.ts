/** In the order the form offers them. */
export const accountTypes = [
  'checking',
  'savings',
  'creditCard',
  'cash',
  'other',
] as const;

export type AccountTypeView = (typeof accountTypes)[number];
