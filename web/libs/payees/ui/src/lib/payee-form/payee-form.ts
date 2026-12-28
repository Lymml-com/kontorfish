import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  distinctMessages,
  injectInputErrorMessage,
  injectTranslate,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { PayeeError } from '../payee-error';
import { payeesTranslations } from '../translations/payees.translations';

/** The form for a payee's name. */
@Component({
  selector: 'kf-payee-form',
  imports: [RouterLink],
  templateUrl: './payee-form.html',
  styleUrl: './payee-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeForm {
  /** The name that is saved. */
  readonly name = input.required<string>();
  readonly errors = input<readonly PayeeError[]>([]);
  readonly saving = input(false);
  /** The name that was entered. */
  readonly submitted = output<string>();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly inputErrorMessage =
    injectInputErrorMessage(payeesTranslations);

  protected readonly messages = computed(() =>
    distinctMessages(this.errors(), (error) =>
      error.reason === 'invalidInput'
        ? this.inputErrorMessage(error)
        : this.t(`error.${error.reason}`),
    ),
  );

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected submit(name: string): void {
    if (!this.saving()) this.submitted.emit(name);
  }
}
