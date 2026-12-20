import { defineTranslations } from '@kontorfish/shared/ui';

export const healthTranslations = defineTranslations('health', {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
});
