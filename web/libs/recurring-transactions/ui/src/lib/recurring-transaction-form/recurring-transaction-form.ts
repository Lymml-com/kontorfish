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
import { RouterLink } from '@angular/router';
import {
  Confirmation,
  DateFormat,
  decimalPlaces,
  distinctMessages,
  exampleAmount,
  formatDay,
  formatMoney,
  formatUnsigned,
  injectInputErrorMessage,
  injectTranslate,
  InputErrorView,
  MoneyFormat,
  OtherAccountView,
  ParsedUnsigned,
  parseUnsigned,
  PayeeField,
  PayeeValue,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { intervalUnits, IntervalUnitView } from '../interval-unit';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';

/** An Account that the recurring transaction can belong to. */
export interface FormAccountView {
  id: string;
  name: string;
  currency: string;
}

export interface RecurringTransactionFormValue extends PayeeValue {
  accountId: string;
  /** In the currency's minor unit, negative for an expense. `null` if it is missing or can't be read. */
  amount: number | null;
  title: string;
  description: string;
  /** `null` if it is missing or not a whole number. */
  intervalCount: number | null;
  intervalUnit: IntervalUnitView;
  /** The first date of a new one, otherwise the next date. A calendar day, such as `2026-12-31`. */
  date: string | null;
  endDate: string | null;
}

/** What was saved of a recurring transaction, as in `RecurringTransactionFormValue`. */
export interface EditedRecurringTransactionView {
  account: FormAccountView;
  amount: number;
  title: string;
  payee: string | null;
  /** Where the other sides are if it creates transfers. */
  otherAccount?: OtherAccountView | null;
  description: string | null;
  intervalCount: number;
  intervalUnit: IntervalUnitView;
  nextDate: string;
  endDate: string | null;
}

/** Why the recurring transaction wasn't saved or deleted. */
export type RecurringTransactionFormError =
  | { reason: 'notSaved' | 'maybeSaved' | 'missing' }
  | { reason: 'notDeleted' | 'maybeDeleted' }
  /** It has changed since it was opened, so it was neither saved nor deleted. */
  | { reason: 'outdated' }
  | ({ reason: 'invalidInput' } & InputErrorView);

/** What the fields hold. */
interface Entered extends PayeeValue {
  isExpense: boolean;
  amount: string;
  title: string;
  description: string;
  intervalCount: string;
  intervalUnit: string;
  date: string;
  endDate: string;
}

/** Why the amount can't be read. */
type AmountError = Extract<ParsedUnsigned, { error: string }>['error'];

/** The form for a new recurring transaction or, if there is a `recurringTransaction`, for editing and deleting it. */
@Component({
  selector: 'kf-recurring-transaction-form',
  imports: [Confirmation, PayeeField, RouterLink],
  templateUrl: './recurring-transaction-form.html',
  styleUrl: './recurring-transaction-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringTransactionForm {
  /** To choose from, in this order. At least one. */
  readonly accounts = input.required<readonly FormAccountView[]>();
  /** The names of the payees to suggest, most recently used first, or `null` if they aren't loaded. */
  readonly payees = input<readonly string[] | null>(null);
  /** Its Account is chosen at first, otherwise the first one. */
  readonly recurringTransaction = input<EditedRecurringTransactionView>();
  /** What the first date of a new one starts as. If it changes, it never replaces a date that was entered. */
  readonly today = input<string | null>(null);
  readonly errors = input<readonly RecurringTransactionFormError[]>([]);
  readonly format = input.required<MoneyFormat>();
  readonly dateFormat = input.required<DateFormat>();
  readonly saving = input(false);
  /** The page that cancelling leads to. */
  readonly returnTo = input.required<string>();
  readonly submitted = output<RecurringTransactionFormValue>();
  /** The User has confirmed it. */
  readonly deleted = output();

  protected readonly t = injectTranslate(recurringTransactionsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly inputErrorMessage = injectInputErrorMessage(
    recurringTransactionsTranslations,
  );
  protected readonly units = intervalUnits;

  protected readonly initialAccount = computed((): FormAccountView => {
    const accounts = this.accounts();
    const own = this.recurringTransaction()?.account.id;
    return accounts.find(({ id }) => id === own) ?? accounts[0];
  });
  protected readonly chosenId = linkedSignal(() => this.initialAccount().id);
  /** The amount is read in its currency. */
  protected readonly account = computed(
    (): FormAccountView =>
      this.accounts().find(({ id }) => id === this.chosenId()) ??
      this.initialAccount(),
  );
  /** To type or pick instead of a payee. None for an existing one, whose other side can't change to an Account yet. */
  protected readonly otherAccounts = computed((): OtherAccountView[] => {
    if (this.recurringTransaction()) return [];
    const own = this.account();
    return this.accounts().filter(
      ({ id, currency }) => id !== own.id && currency === own.currency,
    );
  });
  protected readonly example = computed(() =>
    exampleAmount(this.account().currency, this.format().numbers),
  );

  /** What the fields start with. */
  protected readonly initial = computed((): Entered => {
    const saved = this.recurringTransaction();
    if (!saved) {
      return {
        isExpense: true,
        amount: '',
        title: '',
        payee: '',
        description: '',
        intervalCount: '1',
        intervalUnit: 'months',
        date: this.today() ?? '',
        endDate: '',
      };
    }
    const { amount, account } = saved;
    return {
      isExpense: amount < 0,
      amount: formatUnsigned(
        { amount, currency: account.currency },
        this.format().numbers,
      ),
      title: saved.title,
      payee: saved.payee ?? '',
      description: saved.description ?? '',
      intervalCount: String(saved.intervalCount),
      intervalUnit: saved.intervalUnit,
      date: saved.nextDate,
      endDate: saved.endDate ?? '',
    };
  });

  protected readonly confirmsDeletion = signal(false);

  private readonly amountError = signal<AmountError | null>(null);
  protected readonly messages = computed(() =>
    distinctMessages(this.errors(), (error) => this.message(error)),
  );

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  private readonly accountSelect =
    viewChild.required<ElementRef<HTMLSelectElement>>('accountChoice');

  /** Not there if the other Account is shown instead. */
  private readonly payeeField = viewChild(PayeeField);

  private readonly saveButton =
    viewChild.required<ElementRef<HTMLButtonElement>>('save');

  constructor() {
    afterNextRender(() => {
      // The User may have chosen another Account before the app ran in the browser.
      this.chosenId.set(this.accountSelect().nativeElement.value);
      this.interactive.set(true);
    });
  }

  /** For after a question that saving led to: the browser takes the focus from a button that is disabled while it saves. */
  focusSave(): void {
    this.saveButton().nativeElement.focus();
  }

  /**
   * Also emits a number that can't be read, as `null`: the API then rejects it as missing, together with everything
   * else that is wrong. For the amount, `message` says what is wrong with it.
   */
  protected submit(entered: Omit<Entered, 'payee' | 'otherAccountId'>): void {
    const parsed = parseUnsigned(
      entered.amount,
      this.account().currency,
      this.format().numbers,
    );
    this.amountError.set('error' in parsed ? parsed.error : null);
    const amount = 'error' in parsed ? null : parsed.amount;
    const count = Number(entered.intervalCount || NaN);
    this.submitted.emit({
      accountId: this.account().id,
      amount: amount !== null && entered.isExpense ? -amount : amount,
      title: entered.title,
      ...(this.payeeField()?.value() ?? { payee: '' }),
      description: entered.description,
      intervalCount: Number.isSafeInteger(count) ? count : null,
      intervalUnit: entered.intervalUnit as IntervalUnitView,
      date: entered.date || null,
      endDate: entered.endDate || null,
    });
  }

  protected answerDeletion(confirmed: boolean): void {
    this.confirmsDeletion.set(false);
    if (confirmed) this.deleted.emit();
  }

  private message(error: RecurringTransactionFormError): string {
    if (error.reason !== 'invalidInput') return this.t(`error.${error.reason}`);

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
    const { min, max, last } = params;
    const dateFormat = this.dateFormat();
    switch (code) {
      case 'amount.tooLarge':
        return {
          max: formatMoney(
            { amount: Number(max), currency: this.account().currency },
            this.format(),
          ),
        };
      case 'firstDate.beforeToday':
      case 'nextDate.beforeToday':
        return { min: formatDay(String(min), dateFormat) };
      case 'nextDate.alreadyHandled':
        return { last: formatDay(String(last), dateFormat) };
      case 'firstDate.tooLate':
      case 'nextDate.tooLate':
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
