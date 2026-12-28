import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import {
  distinctMessages,
  injectInputErrorMessage,
  injectTranslate,
  InputErrorView,
} from '@kontorfish/shared/ui';
import { authenticationTranslations } from '../translations/authentication.translations';

export interface CredentialsFormValue {
  email: string;
  password: string;
}

/** Why the credentials were rejected. */
export type CredentialsError =
  | {
      reason:
        'signInFailed' | 'signUpClosed' | 'unreachable' | 'wrongCredentials';
    }
  | ({ reason: 'invalidInput' } & InputErrorView);

/** The sign-up form of a new instance, or the sign-in form. */
@Component({
  selector: 'kf-credentials-form',
  templateUrl: './credentials-form.html',
  styleUrl: './credentials-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CredentialsForm {
  readonly action = input.required<'signUp' | 'signIn'>();
  readonly errors = input<readonly CredentialsError[]>([]);
  readonly submitting = input(false);
  readonly submitted = output<CredentialsFormValue>();

  protected readonly t = injectTranslate(authenticationTranslations);
  private readonly inputErrorMessage = injectInputErrorMessage(
    authenticationTranslations,
  );

  protected readonly isSignUp = computed(() => this.action() === 'signUp');
  protected readonly title = computed(() => this.t(this.action()));
  protected readonly messages = computed(() =>
    distinctMessages(this.errors(), (error) => this.message(error)),
  );

  // Until the app runs in the browser, submitting the server-rendered form would put the password in the URL.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected submit(email: string, password: string): void {
    if (!this.submitting()) this.submitted.emit({ email, password });
  }

  private message(error: CredentialsError): string {
    return error.reason === 'invalidInput'
      ? this.inputErrorMessage(error)
      : this.t(`error.${error.reason}`);
  }
}
