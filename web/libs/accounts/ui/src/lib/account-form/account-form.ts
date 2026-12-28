import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  decimalPlaces,
  exampleAmount,
  formatMoney,
  distinctMessages,
  injectInputErrorMessage,
  injectTranslate,
  InputErrorView,
  MoneyFormat,
  ParsedMoney,
  parseMoney,
  sharedTranslations,
  timeZoneWithSpaces,
} from '@kontorfish/shared/ui';
import { accountTypes, AccountTypeView } from '../account-types';
import { accountsTranslations } from '../translations/accounts.translations';

export interface EditedAccountView {
  name: string;
  type: AccountTypeView;
  currency: string;
}

export interface AccountFormValue extends EditedAccountView {
  /** In the currency's minor unit, or `null` if none was entered. Only a new Account can have one. */
  startingBalance: number | null;
}

/** Why the Account wasn't saved. */
export type AccountFormError =
  | { reason: 'notSaved' | 'maybeSaved' }
  /** The Account to edit doesn't exist any more. */
  | { reason: 'missing' }
  /** It has changed since it was opened. */
  | { reason: 'outdated' }
  | ({ reason: 'invalidInput' } & InputErrorView);

/** Why the starting balance can't be read. */
interface AmountError {
  reason: Extract<ParsedMoney, { error: string }>['error'];
  currency: string;
}

/** The form for a new Account, or for editing the one it is given. */
@Component({
  selector: 'kf-account-form',
  imports: [RouterLink],
  templateUrl: './account-form.html',
  styleUrl: './account-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountForm {
  /** The Account to edit. Its currency is shown but can't be changed. */
  readonly account = input<EditedAccountView>();
  readonly errors = input<readonly AccountFormError[]>([]);
  readonly format = input.required<MoneyFormat>();
  readonly saving = input(false);
  /** The IANA name of the User's time zone if it is on a different day than the device. */
  readonly timeZoneOnOtherDay = input<string | null>(null);
  readonly submitted = output<AccountFormValue>();

  protected readonly t = injectTranslate(accountsTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly inputErrorMessage =
    injectInputErrorMessage(accountsTranslations);

  protected readonly types = accountTypes;
  protected readonly currencies = ['EUR'];
  protected readonly startingBalanceExample = computed(() =>
    exampleAmount(this.currencies[0], this.format().numbers),
  );

  /** Where the User's time zone is, such as `New York` for `America/New_York`. */
  protected readonly placeOnOtherDay = computed(() => {
    const place = this.timeZoneOnOtherDay()?.split('/').at(-1);
    return place && timeZoneWithSpaces(place);
  });

  // Missing when editing.
  private readonly startingBalance =
    viewChild<ElementRef<HTMLInputElement>>('startingBalance');
  private readonly amountError = signal<AmountError | null>(null);
  protected readonly messages = computed(() => {
    const amountError = this.amountError();
    if (amountError) return [this.amountMessage(amountError)];
    return distinctMessages(this.errors(), (error) => this.message(error));
  });

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected submit(name: string, type: string, currency: string): void {
    if (this.saving()) return;
    const startingBalance = this.startingBalance()?.nativeElement.value ?? '';
    const parsed = parseMoney(startingBalance, currency, this.format().numbers);
    if ('error' in parsed) {
      this.amountError.set({ reason: parsed.error, currency });
      return;
    }

    this.amountError.set(null);
    this.submitted.emit({
      name,
      type: type as AccountTypeView,
      currency,
      startingBalance: parsed.amount,
    });
  }

  private message(error: AccountFormError): string {
    if (error.reason !== 'invalidInput') return this.t(`error.${error.reason}`);

    const { code, params } = error;
    if (code !== 'startingBalance.tooLarge') {
      return this.inputErrorMessage(error);
    }
    // The only value that isn't shown as it is: an amount in the currency's minor unit.
    const currency = params?.['currency'];
    // The API repeats the request's currency, and a request can lack one. The limit then can't be shown.
    if (typeof currency !== 'string') return this.inputErrorMessage({});
    const max = { amount: Number(params?.['max']), currency };
    return this.inputErrorMessage({
      code,
      params: { max: formatMoney(max, this.format()) },
    });
  }

  private amountMessage({ reason, currency }: AmountError): string {
    const places = decimalPlaces(currency);
    const example = exampleAmount(currency, this.format().numbers);
    return reason === 'tooManyDecimals' && places === 0
      ? this.t('amountError.noDecimals', { example })
      : this.t(`amountError.${reason}`, { places, example });
  }
}
