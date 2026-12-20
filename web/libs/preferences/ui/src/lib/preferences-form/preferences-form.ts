import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from '@angular/core';
import {
  injectTranslate,
  Language,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { preferencesTranslations } from '../translations/preferences.translations';

/** What "Automatic" currently results in, for each Preference. */
export interface AutomaticPreferencesView {
  language: Language;
}

export type PreferencesView = {
  [P in keyof AutomaticPreferencesView]:
    | 'automatic'
    | AutomaticPreferencesView[P];
};

// Each language by its own name, so that whoever can't read the current one finds theirs.
const languageNames = { en: 'language.en', de: 'language.de' } as const;

@Component({
  selector: 'kf-preferences-form',
  templateUrl: './preferences-form.html',
  styleUrl: './preferences-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreferencesForm {
  readonly preferences = input.required<PreferencesView>();
  readonly automatic = input.required<AutomaticPreferencesView>();
  readonly saving = input(false);
  readonly saveFailed = input(false);
  readonly submitted = output<PreferencesView>();

  protected readonly t = injectTranslate(preferencesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly languageNames = languageNames;
  protected readonly languages = Object.keys(languageNames) as Language[];

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected submit(language: string): void {
    this.submitted.emit({ language: language as PreferencesView['language'] });
  }
}
