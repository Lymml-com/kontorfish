import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

/** Who is signed in, and the button that ends their session. */
@Component({
  selector: 'kf-session-bar',
  template: `
    <p data-testid="signed-in-user">Signed in as {{ email() }}</p>
    <button type="button" [disabled]="signingOut()" (click)="signOut.emit()">
      Sign out
    </button>
    @if (signOutFailed()) {
      <p role="alert">
        Signing out failed, so you're still signed in. Try again in a moment.
      </p>
    }
  `,
  styleUrl: './session-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionBar {
  readonly email = input.required<string | null>();
  readonly signingOut = input(false);
  readonly signOutFailed = input(false);
  readonly signOut = output<void>();
}
