import { defineTranslations } from '@kontorfish/shared/ui';

export const recurringTransactionsTranslations = defineTranslations(
  'recurringTransactions',
  {
    en: () => import('./en.json'),
    de: () => import('./de.json'),
  },
);
