import { defineTranslations } from '@kontorfish/shared/ui';

export const accountsTranslations = defineTranslations('accounts', {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
});
