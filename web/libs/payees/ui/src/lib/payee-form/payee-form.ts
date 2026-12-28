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
  distinctMessages,
  injectInputErrorMessage,
  injectTranslate,
  InputErrorView,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

/** Why the payee wasn't changed. */
export type PayeeFormError =
  | { reason: 'notSaved' | 'maybeSaved' }
  /** The payee doesn't exist any more. */
  | { reason: 'missing' }
  /** It has changed since it was opened. */
  | { reason: 'outdated' }
  | ({ reason: 'invalidInput' } & InputErrorView);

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
  readonly errors = input<readonly PayeeFormError[]>([]);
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

  private readonly saveButton =
    viewChild.required<ElementRef<HTMLButtonElement>>('save');

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  /** For after a question that saving led to: the browser takes the focus from a button that is disabled while it saves. */
  focusSave(): void {
    this.saveButton().nativeElement.focus();
  }
}
