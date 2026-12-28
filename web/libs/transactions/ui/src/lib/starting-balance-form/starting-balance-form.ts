import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  askWhile,
  ConfirmationQuestion,
  DateFormat,
  decimalPlaces,
  distinctMessages,
  exampleAmount,
  formatDay,
  formatMoney,
  formatUnsigned,
  injectConfirm,
  injectInputErrorMessage,
  injectTranslate,
  InputErrorView,
  MoneyFormat,
  ParsedMoney,
  parseMoney,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import {
  BeforeStartView,
  FormAccountView,
  isBeforeStart,
} from '../transaction-form/transaction-form';
import { transactionsTranslations } from '../translations/transactions.translations';

export interface StartingBalanceFormValue {
  /** In the currency's minor unit, negative for debt. `null` if it is missing or can't be read. */
  amount: number | null;
  /** A calendar day, such as `2026-12-31`. */
  date: string | null;
  /** The User has accepted that transactions end up before it. */
  acceptBeforeStart?: boolean;
}

/** What was saved of a starting balance. */
export interface EditedStartingBalanceView {
  amount: number;
  date: string;
}

/** Why the starting balance wasn't saved or deleted. `missing`: the Account has none any more. */
export type StartingBalanceFormError =
  | { reason: 'notSaved' | 'maybeSaved' | 'missing' }
  | { reason: 'notDeleted' | 'maybeDeleted' }
  /** It has changed since it was opened, so it was neither saved nor deleted. */
  | { reason: 'outdated' }
  /** It puts transactions before it. `start` is its day, such as `2026-12-01`. */
  | BeforeStartView
  | ({ reason: 'invalidInput' } & InputErrorView);

type AmountError = Extract<ParsedMoney, { error: string }>['error'];

/** The form for adding a starting balance or, if there is a `startingBalance`, for correcting and deleting it. */
@Component({
  selector: 'kf-starting-balance-form',
  imports: [RouterLink],
  templateUrl: './starting-balance-form.html',
  styleUrl: '../transaction-form/transaction-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartingBalanceForm {
  readonly account = input.required<FormAccountView>();
  readonly startingBalance = input<EditedStartingBalanceView>();
  /** What the date of a new starting balance starts as. If it changes, it never replaces a date that was entered. */
  readonly today = input<string | null>(null);
  readonly errors = input<readonly StartingBalanceFormError[]>([]);
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  readonly saving = input(false);
  /** The page that cancelling leads to. */
  readonly returnTo = input.required<string>();
  readonly submitted = output<StartingBalanceFormValue>();
  /** The User has confirmed it. */
  readonly deleted = output();

  protected readonly t = injectTranslate(transactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly confirm = injectConfirm();
  private readonly inputErrorMessage = injectInputErrorMessage(
    transactionsTranslations,
  );

  protected readonly example = computed(() =>
    exampleAmount(this.account().currency, this.format().numbers),
  );

  /** What the fields start with. */
  protected readonly initial = computed(() => {
    const startingBalance = this.startingBalance();
    if (!startingBalance) return { amount: '', date: this.today() ?? '' };

    const { amount, date } = startingBalance;
    const unsigned = formatUnsigned(
      { amount: Math.abs(amount), currency: this.account().currency },
      this.format().numbers,
    );
    return { amount: amount < 0 ? `-${unsigned}` : unsigned, date };
  });

  private readonly amountError = signal<AmountError | null>(null);
  protected readonly messages = computed(() =>
    distinctMessages(
      this.errors().filter((error) => !isBeforeStart(error)),
      (error) => this.message(error),
    ),
  );

  private readonly lastSubmitted = signal<StartingBalanceFormValue | undefined>(
    undefined,
  );
  /** The warning about what was submitted last, until the User answers it. */
  private readonly warning = linkedSignal({
    source: () => ({ errors: this.errors(), submitted: this.lastSubmitted() }),
    computation: ({ errors, submitted }) =>
      submitted ? errors.find(isBeforeStart) : undefined,
  });
  private readonly warningQuestion = computed(
    (): ConfirmationQuestion | undefined => {
      const warning = this.warning();
      if (!warning) return undefined;
      const start = formatDay(warning.start, this.dateFormat());
      return {
        question: this.t('startingBalanceBeforeStartQuestion'),
        explanation: [
          this.t('startingBalanceBeforeStartExplanation', { start }),
        ],
        confirmLabel: this.t('saveAnyway'),
        cancelLabel: this.t('goBack'),
      };
    },
  );

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
    askWhile(this.warningQuestion, this.confirm, (saveAnyway) =>
      this.answerWarning(saveAnyway),
    );
  }

  /** Also emits an amount that can't be read, as `null`, so that the API reports it with everything else. */
  protected submit(amount: string, date: string): void {
    if (this.saving()) return;
    const parsed = parseMoney(
      amount,
      this.account().currency,
      this.format().numbers,
    );
    this.amountError.set('error' in parsed ? parsed.error : null);
    const value: StartingBalanceFormValue = {
      amount: 'error' in parsed ? null : parsed.amount,
      date: date || null,
    };
    this.lastSubmitted.set(value);
    this.submitted.emit(value);
  }

  /** "Go back" leaves everything as it was entered. */
  private answerWarning(saveAnyway: boolean): void {
    this.warning.set(undefined);
    const value = this.lastSubmitted();
    if (saveAnyway && value) {
      this.submitted.emit({ ...value, acceptBeforeStart: true });
    }
  }

  protected async askToDelete(): Promise<void> {
    if (this.saving()) return;
    const confirmed = await this.confirm({
      question: this.t('deleteStartingBalanceQuestion'),
      explanation: [this.t('deleteStartingBalanceExplanation')],
      confirmLabel: this.t('delete'),
    });
    if (confirmed) this.deleted.emit();
  }

  private message(
    error: Exclude<StartingBalanceFormError, BeforeStartView>,
  ): string {
    if (error.reason !== 'invalidInput') {
      return this.t(`startingBalanceError.${error.reason}`);
    }

    const amountError = this.amountError();
    if (error.code === 'amount.missing' && amountError) {
      return this.amountMessage(amountError);
    }
    return this.inputErrorMessage({
      code: error.code,
      params: this.shownParams(error),
    });
  }

  /** The values for a message, with amounts and days in the User's formats. */
  private shownParams({ code, params = {} }: InputErrorView) {
    const { min, max } = params;
    const dateFormat = this.dateFormat();
    switch (code) {
      case 'amount.tooLarge':
        return {
          max: formatMoney(
            { amount: Number(max), currency: this.account().currency },
            this.format(),
          ),
        };
      case 'date.tooEarly':
        return { min: formatDay(String(min), dateFormat) };
      case 'date.tooLate':
        return { max: formatDay(String(max), dateFormat) };
      default:
        return params;
    }
  }

  private amountMessage(error: AmountError): string {
    const places = decimalPlaces(this.account().currency);
    const example = this.example();
    return error === 'tooManyDecimals' && places === 0
      ? this.t('amountError.noDecimals', { example })
      : this.t(`amountError.${error}`, { places, example });
  }
}
