import {
  inject,
  InjectionToken,
  makeStateKey,
  REQUEST,
  TransferState,
} from '@angular/core';

const languageKey = makeStateKey<string>('language');

/**
 * The browser's language, for formatting. The server takes it from the request and hands it to the browser with the
 * page, so that both show the same.
 */
export const LANGUAGE = new InjectionToken<string>('LANGUAGE', {
  providedIn: 'root',
  factory: () => {
    const transferState = inject(TransferState);
    const request = inject(REQUEST, { optional: true });
    if (!request) {
      return transferState.get(languageKey, navigator.language);
    }

    const language = preferredLanguage(request.headers.get('accept-language'));
    if (!language) return 'en';
    transferState.set(languageKey, language);
    return language;
  },
});

/** The language with the highest weight in an Accept-Language header that this server can format for. */
function preferredLanguage(header: string | null): string | undefined {
  return (header ?? '')
    .split(',')
    .map((entry) => {
      const [tag, ...parameters] = entry.split(';').map((part) => part.trim());
      const weight = parameters.find((parameter) => parameter.startsWith('q='));
      return { tag, weight: weight ? Number(weight.slice(2)) : 1 };
    })
    .filter(({ tag, weight }) => weight > 0 && isSupported(tag))
    .sort((a, b) => b.weight - a.weight)[0]?.tag;
}

function isSupported(tag: string): boolean {
  try {
    return Intl.NumberFormat.supportedLocalesOf(tag).length > 0;
  } catch {
    // The header can contain anything, such as *, which is no language tag.
    return false;
  }
}
