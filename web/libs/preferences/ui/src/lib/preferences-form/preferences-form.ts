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
  CurrencyDisplay,
  CurrencyPosition,
  exampleAmount,
  formatMoney,
  injectTranslate,
  Language,
  NumberFormat,
  numberFormats,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { preferencesTranslations } from '../translations/preferences.translations';

/** What "Automatic" currently results in, for each Preference. */
export interface AutomaticPreferencesView {
  language: Language;
  numberFormat: NumberFormat;
  currencyPosition: CurrencyPosition;
  currencyDisplay: CurrencyDisplay;
}

export type PreferencesView = {
  [P in keyof AutomaticPreferencesView]:
    | 'automatic'
    | AutomaticPreferencesView[P];
};

// Each language by its own name, so that whoever can't read the current one finds theirs.
const languageNames = { en: 'language.en', de: 'language.de' } as const;

const currencyPositionNames = {
  before: 'currencyPosition.before',
  after: 'currencyPosition.after',
} as const;

const currencyDisplayNames = {
  symbol: 'currencyDisplay.symbol',
  code: 'currencyDisplay.code',
} as const;

const keysOf = <K extends string>(names: Record<K, unknown>) =>
  Object.keys(names) as K[];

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
  protected readonly fields = computed(() => [
    this.field('language', keysOf(languageNames), (language) =>
      this.t(languageNames[language]),
    ),
    this.field('numberFormat', numberFormats, (format) =>
      exampleAmount('EUR', format),
    ),
    this.field('currencyPosition', keysOf(currencyPositionNames), (position) =>
      this.t(currencyPositionNames[position]),
    ),
    this.field('currencyDisplay', keysOf(currencyDisplayNames), (display) =>
      this.t(currencyDisplayNames[display]),
    ),
  ]);

  private readonly form =
    viewChild.required<ElementRef<HTMLFormElement>>('form');
  private readonly chosen = linkedSignal(() => this.preferences());
  /** An amount as it looks with what is chosen, also before it is saved. */
  protected readonly example = computed(() =>
    formatMoney(
      { amount: 123456, currency: 'EUR' },
      {
        numbers: this.applied('numberFormat'),
        currencyPosition: this.applied('currencyPosition'),
        currencyDisplay: this.applied('currencyDisplay'),
      },
    ),
  );

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => {
      // It can have been changed before the app runs in the browser.
      this.readChoices();
      this.interactive.set(true);
    });
  }

  /** Each select has the name of its Preference. */
  protected readChoices(): void {
    const choices = new FormData(this.form().nativeElement);
    this.chosen.set(Object.fromEntries(choices) as unknown as PreferencesView);
  }

  protected submit(): void {
    this.readChoices();
    this.submitted.emit(this.chosen());
  }

  /** A select with "Automatic" and what it results in, followed by the Preference's own options. */
  private field<P extends keyof AutomaticPreferencesView>(
    name: P,
    options: readonly AutomaticPreferencesView[P][],
    textOf: (option: AutomaticPreferencesView[P]) => string,
  ) {
    const result = textOf(this.automatic()[name]);
    return {
      name,
      options: [
        { value: 'automatic', text: this.t('automatic', { result }) },
        ...options.map((value) => ({ value, text: textOf(value) })),
      ],
    };
  }

  private applied<P extends keyof AutomaticPreferencesView>(
    preference: P,
  ): AutomaticPreferencesView[P] {
    const chosen: 'automatic' | AutomaticPreferencesView[P] =
      this.chosen()[preference];
    return chosen === 'automatic' ? this.automatic()[preference] : chosen;
  }
}
