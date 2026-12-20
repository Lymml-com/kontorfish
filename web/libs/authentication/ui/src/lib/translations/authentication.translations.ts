import { defineTranslations } from '@kontorfish/shared/ui';

export const authenticationTranslations = defineTranslations('authentication', {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
});
