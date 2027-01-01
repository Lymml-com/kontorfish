import {
  DOCUMENT,
  EnvironmentProviders,
  inject,
  Injectable,
  Injector,
  makeEnvironmentProviders,
  provideAppInitializer,
  runInInjectionContext,
} from '@angular/core';
import {
  provideTransloco,
  provideTranslocoTranspiler,
  TranslocoService,
  TranslocoTranspiler,
  TranspileParams,
} from '@jsverse/transloco';
import { firstValueFrom, forkJoin } from 'rxjs';

export type Language = 'en' | 'de';

type Texts = Record<string, string>;
type TranslationFile<T extends Texts> = () => Promise<{ default: T }>;

/** The translation files of one domain, or the shared ones. */
export interface Translations<T extends Texts = Texts> {
  scope: string;
  files: Record<Language, TranslationFile<T>>;
}

/** English sets the keys, so a key that German lacks doesn't compile. */
export function defineTranslations<T extends Texts>(
  scope: string,
  files: { en: TranslationFile<T>; de: TranslationFile<NoInfer<T>> },
): Translations<T> {
  return { scope, files };
}

/**
 * Returns the function that translates a key of these translations, with the values for its placeholders. They must
 * have been loaded before: there is no placeholder text, which would make the page flicker.
 */
export function injectTranslate<T extends Texts>({ scope }: Translations<T>) {
  const transloco = inject(TranslocoService);
  return (
    key: keyof T & string,
    params?: Record<string, string | number>,
  ): string =>
    transloco.translate(key, params, `${scope}/${transloco.activeLang()}`);
}

/** The language that the texts are shown in, for names that the browser knows, such as those of months. */
export function injectTextLanguage(): () => Language {
  const transloco = inject(TranslocoService);
  return () => transloco.activeLang() as Language;
}

/** Like `injectTranslate`, for a key that comes from outside: returns `undefined` if there is no such text. */
export function injectFindTranslation({ scope }: Translations) {
  const transloco = inject(TranslocoService);
  return (key: string, params?: Record<string, string>): string | undefined => {
    const path = `${scope}/${transloco.activeLang()}`;
    const texts = transloco.getTranslation(path);
    return Object.keys(texts).includes(key)
      ? transloco.translate(key, params, path)
      : undefined;
  };
}

/** A route's `resolve` with this loads a domain's translations before any of its pages is shown. */
export const loadTranslations =
  (...translations: Translations[]) =>
  async (): Promise<void> => {
    const transloco = inject(TranslocoService);
    const language = transloco.getActiveLang() as Language;
    await firstValueFrom(
      forkJoin(
        translations.map(({ scope, files }) => {
          const path = `${scope}/${language}`;
          return transloco.load(path, {
            inlineLoader: { [path]: files[language] },
          });
        }),
      ),
    );
  };

/**
 * Sets up Transloco, and loads the translations that every page needs before the app starts. `language` is called in an
 * injection context.
 */
export function provideTranslations(
  language: () => Language | Promise<Language>,
  ...translations: Translations[]
): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideTransloco({
      config: { availableLangs: ['en', 'de'] satisfies Language[] },
    }),
    provideTranslocoTranspiler(PlaceholderTranspiler),
    provideAppInitializer(async () => {
      const injector = inject(Injector);
      const active = await language();
      injector.get(DOCUMENT).documentElement.lang = active;
      injector.get(TranslocoService).setActiveLang(active);
      await runInInjectionContext(injector, loadTranslations(...translations));
    }),
  ]);
}

/**
 * Transloco's own transpiler also replaces placeholders inside the values. What a User entered would then not stay
 * as it is, and `{{ name }}` as a name would even keep it in an endless loop, on the server for everyone.
 */
@Injectable()
class PlaceholderTranspiler implements TranslocoTranspiler {
  transpile({ value, params = {} }: TranspileParams): string {
    return String(value).replace(/{{\s*(\w+)\s*}}/g, (_, name) =>
      String(params[name] ?? ''),
    );
  }
}
