import { defineTranslations } from '@kontorfish/shared/ui';

export const preferencesTranslations = defineTranslations('preferences', {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
});
