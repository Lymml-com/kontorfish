import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';

export interface CredentialsFormValue {
  email: string;
  password: string;
}

/** The sign-up form of a new instance, or the sign-in form. */
@Component({
  selector: 'kf-credentials-form',
  templateUrl: './credentials-form.html',
  styleUrl: './credentials-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CredentialsForm {
  readonly action = input.required<'signUp' | 'signIn'>();
  readonly errors = input<readonly string[]>([]);
  readonly submitting = input(false);
  readonly submitted = output<CredentialsFormValue>();

  protected readonly isSignUp = computed(() => this.action() === 'signUp');
  protected readonly title = computed(() =>
    this.isSignUp() ? 'Sign up' : 'Sign in',
  );

  // Until the app runs in the browser, submitting the server-rendered form would put the password in the URL.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }
}
