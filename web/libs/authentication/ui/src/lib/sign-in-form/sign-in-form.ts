import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from '@angular/core';

export interface SignInFormValue {
  email: string;
  password: string;
}

@Component({
  selector: 'kf-sign-in-form',
  templateUrl: './sign-in-form.html',
  styleUrl: './sign-in-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInForm {
  readonly errors = input<readonly string[]>([]);
  readonly submitting = input(false);
  readonly signIn = output<SignInFormValue>();

  // Until the app runs in the browser, submitting the server-rendered form would put the password in the URL.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }
}
