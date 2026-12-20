import {
  inject,
  InjectionToken,
  makeStateKey,
  REQUEST,
  TransferState,
} from '@angular/core';
import { ChosenPreferences } from './preferences';

/** The languages Kontorfish is translated into. English is the fallback. */
const translated = ['en', 'de'] as const;

export type Language = (typeof translated)[number];

const automaticLanguageKey = makeStateKey<Language>('automaticLanguage');
const formatLanguageKey = makeStateKey<string>('formatLanguage');

/** The language of the texts: the one the User has chosen, otherwise `AUTOMATIC_LANGUAGE`. */
export const LANGUAGE = new InjectionToken<Language>('LANGUAGE', {
  providedIn: 'root',
  factory: () => {
    // Always injected, so that the server hands it to the browser even if it isn't used.
    const automatic = inject(AUTOMATIC_LANGUAGE);
    const chosen = inject(ChosenPreferences).value.language;
    return chosen === 'automatic' ? automatic : chosen;
  },
});

/**
 * What "Automatic" results in: the best match among the browser's languages. The server takes them from the request
 * and hands the result to the browser with the page, so that both show the same.
 */
export const AUTOMATIC_LANGUAGE = new InjectionToken<Language>(
  'AUTOMATIC_LANGUAGE',
  {
    providedIn: 'root',
    factory: () => {
      const transferState = inject(TransferState);
      const request = inject(REQUEST, { optional: true });
      if (!request) {
        return transferState.get(
          automaticLanguageKey,
          bestMatch(navigator.languages),
        );
      }

      const language = bestMatch(acceptedLanguages(request));
      transferState.set(automaticLanguageKey, language);
      return language;
    },
  },
);

/**
 * The browser's language, for formatting only, so it can be one without a translation. The server hands it to the
 * browser like `LANGUAGE`.
 */
export const FORMAT_LANGUAGE = new InjectionToken<string>('FORMAT_LANGUAGE', {
  providedIn: 'root',
  factory: () => {
    const transferState = inject(TransferState);
    const request = inject(REQUEST, { optional: true });
    if (!request) {
      return transferState.get(formatLanguageKey, navigator.language);
    }

    const language = acceptedLanguages(request).find(canFormat);
    if (!language) return 'en';
    transferState.set(formatLanguageKey, language);
    return language;
  },
});

function bestMatch(languages: readonly string[]): Language {
  for (const tag of languages) {
    const language = tag.split('-')[0].toLowerCase();
    const match = translated.find((candidate) => candidate === language);
    if (match) return match;
  }
  return 'en';
}

/** What the Accept-Language header lists, the preferred one first. It can contain anything, such as `*`. */
function acceptedLanguages(request: Request): string[] {
  return (request.headers.get('accept-language') ?? '')
    .split(',')
    .map((entry) => {
      const [tag, ...parameters] = entry.split(';').map((part) => part.trim());
      const weight = parameters.find((parameter) => parameter.startsWith('q='));
      return { tag, weight: weight ? Number(weight.slice(2)) : 1 };
    })
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map(({ tag }) => tag);
}

function canFormat(tag: string): boolean {
  try {
    return Intl.NumberFormat.supportedLocalesOf(tag).length > 0;
  } catch {
    return false;
  }
}
