import { defineTranslations } from '@kontorfish/shared/ui';

export const appTranslations = defineTranslations('app', {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
});
