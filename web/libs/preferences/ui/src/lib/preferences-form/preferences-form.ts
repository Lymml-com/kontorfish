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
  injectInputErrorMessage,
  injectTranslate,
  InputErrorView,
  Language,
  NumberFormat,
  numberFormats,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { preferencesTranslations } from '../translations/preferences.translations';
import { knownTimeZones, readTimeZone, showTimeZone } from './time-zones';

/** The Preferences that are chosen from a few options. */
interface SelectedPreferences {
  language: Language;
  numberFormat: NumberFormat;
  currencyPosition: CurrencyPosition;
  currencyDisplay: CurrencyDisplay;
}

/** What "Automatic" currently results in, for each Preference. */
export interface AutomaticPreferencesView extends SelectedPreferences {
  /** `null` until the page runs in the browser, because the server can't know the device's. */
  timeZone: string | null;
}

type SelectedView = {
  [P in keyof SelectedPreferences]: 'automatic' | SelectedPreferences[P];
};

export interface PreferencesView extends SelectedView {
  /** `automatic` or an IANA name, which this browser may not know. */
  timeZone: string;
}

/** Why the Preferences weren't saved. */
export type PreferencesFormError =
  | { reason: 'notSaved' }
  | ({ reason: 'invalidInput' } & InputErrorView);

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
  readonly errors = input<readonly PreferencesFormError[]>([]);
  readonly submitted = output<PreferencesView>();

  protected readonly t = injectTranslate(preferencesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly inputErrorMessage = injectInputErrorMessage(
    preferencesTranslations,
  );
  protected readonly messages = computed(() => {
    const messages = this.errors().map((error) =>
      error.reason === 'notSaved'
        ? this.t('saveFailed')
        : this.inputErrorMessage(error),
    );
    // Several errors can have the same general message.
    return [...new Set(messages)];
  });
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

  /** Empty for "Automatic", so that typing searches right away. */
  protected readonly shownTimeZone = computed(() => {
    const { timeZone } = this.preferences();
    return timeZone === 'automatic' ? '' : showTimeZone(timeZone);
  });
  protected readonly deviceTimeZone = computed(() => {
    const { timeZone } = this.automatic();
    return timeZone === null ? null : showTimeZone(timeZone);
  });
  // Filled in the browser: the server may know others.
  protected readonly timeZones = signal<string[]>([]);

  private readonly form =
    viewChild.required<ElementRef<HTMLFormElement>>('form');
  private readonly chosen = linkedSignal<SelectedView>(() =>
    this.preferences(),
  );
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
      this.timeZones.set(knownTimeZones().map(showTimeZone));
      this.interactive.set(true);
    });
  }

  /** Each field has the name of its Preference. */
  protected readChoices(): PreferencesView {
    const { timeZone, ...chosen } = Object.fromEntries(
      new FormData(this.form().nativeElement),
    ) as unknown as PreferencesView;
    this.chosen.set(chosen);
    return { ...chosen, timeZone: this.chosenTimeZone(timeZone) };
  }

  protected submit(): void {
    this.submitted.emit(this.readChoices());
  }

  private chosenTimeZone(text: string): string {
    const entered = text.trim();
    return entered === '' || entered === this.t('timeZone.automatic')
      ? 'automatic'
      : readTimeZone(entered);
  }

  /** A select with "Automatic" and what it results in, followed by the Preference's own options. */
  private field<P extends keyof SelectedPreferences>(
    name: P,
    options: readonly SelectedPreferences[P][],
    textOf: (option: SelectedPreferences[P]) => string,
  ) {
    const automatic: SelectedPreferences = this.automatic();
    const result = textOf(automatic[name]);
    return {
      name,
      options: [
        { value: 'automatic', text: this.t('automatic', { result }) },
        ...options.map((value) => ({ value, text: textOf(value) })),
      ],
    };
  }

  private applied<P extends keyof SelectedPreferences>(
    preference: P,
  ): SelectedPreferences[P] {
    const automatic: SelectedPreferences = this.automatic();
    const chosen: 'automatic' | SelectedPreferences[P] =
      this.chosen()[preference];
    return chosen === 'automatic' ? automatic[preference] : chosen;
  }
}
