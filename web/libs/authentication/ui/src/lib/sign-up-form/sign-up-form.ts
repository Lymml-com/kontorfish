import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from '@angular/core';

export interface SignUpFormValue {
  email: string;
  password: string;
}

@Component({
  selector: 'kf-sign-up-form',
  templateUrl: './sign-up-form.html',
  styleUrl: './sign-up-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignUpForm {
  readonly errors = input<readonly string[]>([]);
  readonly submitting = input(false);
  readonly signUp = output<SignUpFormValue>();

  // Until the app runs in the browser, submitting the server-rendered form would put the password in the URL.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }
}
