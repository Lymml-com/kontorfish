import { sharedTranslations } from './shared.translations';
import {
  injectFindTranslation,
  injectTranslate,
  Translations,
} from './translations';

/** An error the API reports for the input. Without a code, it only said that the input is invalid. */
export interface InputErrorView {
  code?: string;
  params?: Record<string, unknown>;
}

/**
 * Returns the function that gives the message for an error the API reports: the domain's text `inputError.<code>`, or
 * the general one if there is none.
 */
export function injectInputErrorMessage(translations: Translations) {
  const find = injectFindTranslation(translations);
  const shared = injectTranslate(sharedTranslations);
  return ({ code, params = {} }: InputErrorView): string =>
    find(`inputError.${code}`, toTexts(params)) ?? shared('inputRejected');
}

/** The messages for a form's errors, each only once: several errors can have the same general message. */
export function distinctMessages<E>(
  errors: readonly E[],
  messageOf: (error: E) => string,
): string[] {
  return [...new Set(errors.map(messageOf))];
}

function toTexts(params: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(params).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.join(', ') : String(value),
    ]),
  );
}
