import { defineTranslations } from './translations';

/** Texts that several domains use. */
export const sharedTranslations = defineTranslations('shared', {
  en: () => import('./en.json'),
  de: () => import('./de.json'),
});
