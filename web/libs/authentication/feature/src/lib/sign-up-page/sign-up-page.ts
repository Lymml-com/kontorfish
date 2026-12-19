import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { SignUpForm } from '@kontorfish/authentication/ui';

@Component({
  selector: 'kf-sign-up-page',
  imports: [SignUpForm],
  template: `
    @switch (store.status()) {
      @case ('loading') {
        <p role="status">Loading…</p>
      }
      @case ('unreachable') {
        <p role="alert">Kontorfish couldn't be reached.</p>
        <button type="button" (click)="store.load()">Try again</button>
      }
      @case ('noUser') {
        <kf-sign-up-form
          [errors]="store.signUpErrors()"
          [submitting]="store.signingUp()"
          (signUp)="store.signUp($event)"
        />
      }
      @case ('signedOut') {
        @for (error of store.signUpErrors(); track error) {
          <p role="alert">{{ error }}</p>
        }
        <p>Sign-up is closed, because this Kontorfish already has a User.</p>
      }
      @case ('signedIn') {
        <p role="status" data-testid="signed-in-user">
          Signed in as {{ store.email() }}
        </p>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignUpPage {
  protected readonly store = inject(AuthenticationStore);
}
