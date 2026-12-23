import { defineTranslations } from '@kontorfish/shared/ui';

export const transactionsTranslations = defineTranslations('transactions', {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
});
