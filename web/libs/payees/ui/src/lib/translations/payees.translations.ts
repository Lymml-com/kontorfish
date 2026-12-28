import { defineTranslations } from '@kontorfish/shared/ui';

export const payeesTranslations = defineTranslations('payees', {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
});
