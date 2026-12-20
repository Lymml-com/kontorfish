import { inject, StateKey, TransferState } from '@angular/core';
import { FORMAT_LANGUAGE } from './language';

/**
 * What "Automatic" results in for a format: the usual one for the browser's language. The server hands it to the
 * browser with the page, because the two can know different formats for a language.
 */
export function injectAutomaticFormat<T>(
  key: StateKey<T>,
  usualFormat: (parts: Intl.NumberFormatPart[]) => T,
): T {
  const transferState = inject(TransferState);
  const format =
    transferState.get(key, null) ??
    usualFormat(usualAmount(inject(FORMAT_LANGUAGE)));
  transferState.set(key, format);
  return format;
}

/** The parts of an amount as it is usually written in the language. */
function usualAmount(language: string): Intl.NumberFormatPart[] {
  return new Intl.NumberFormat(language, {
    style: 'currency',
    currency: 'EUR',
    numberingSystem: 'latn',
  }).formatToParts(1234567.8);
}
