import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  exampleAmount,
  formatMoney,
  injectTranslate,
  Language,
  MoneyFormat,
  NumberFormat,
  numberFormats,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { preferencesTranslations } from '../translations/preferences.translations';

/** What "Automatic" currently results in, for each Preference. */
export interface AutomaticPreferencesView {
  language: Language;
  numberFormat: NumberFormat;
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
  /** The language whose usual places for the sign and the currency the example uses. */
  readonly formatLanguage = input.required<string>();
  readonly saving = input(false);
  readonly saveFailed = input(false);
  readonly submitted = output<PreferencesView>();

  protected readonly t = injectTranslate(preferencesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly languageNames = languageNames;
  protected readonly languages = Object.keys(languageNames) as Language[];

  protected readonly numberFormats = numberFormats;

  private readonly numberFormatField =
    viewChild.required<ElementRef<HTMLSelectElement>>('numberFormatField');
  private readonly numberFormat = linkedSignal(
    () => this.preferences().numberFormat,
  );
  /** An amount as it looks with what is chosen, also before it is saved. */
  protected readonly example = computed(() => {
    const chosen = this.numberFormat();
    const format: MoneyFormat = {
      numbers: chosen === 'automatic' ? this.automatic().numberFormat : chosen,
      language: this.formatLanguage(),
    };
    return formatMoney({ amount: 123456, currency: 'EUR' }, format);
  });

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => {
      // It can have been changed before the app runs in the browser.
      this.chooseNumberFormat(this.numberFormatField().nativeElement.value);
      this.interactive.set(true);
    });
  }

  protected numberFormatName(format: NumberFormat): string {
    return exampleAmount('EUR', format);
  }

  protected chooseNumberFormat(numberFormat: string): void {
    this.numberFormat.set(numberFormat as PreferencesView['numberFormat']);
  }

  protected submit(language: string): void {
    this.submitted.emit({
      language: language as PreferencesView['language'],
      numberFormat: this.numberFormat(),
    });
  }
}
