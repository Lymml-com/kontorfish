import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { SignInForm, SignUpForm } from '@kontorfish/authentication/ui';

/**
 * Both `/sign-up` and `/sign-in`. The instance decides which form it shows, not the path: sign-up can close while
 * the page is open.
 */
@Component({
  selector: 'kf-authentication-page',
  imports: [RouterLink, SignInForm, SignUpForm],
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
          [errors]="store.errors()"
          [submitting]="store.submitting()"
          (signUp)="store.signUp($event)"
        />
      }
      @case ('signedOut') {
        <kf-sign-in-form
          [errors]="store.errors()"
          [submitting]="store.submitting()"
          (signIn)="store.signIn($event)"
        />
      }
      @case ('signedIn') {
        <p role="status">You're signed in.</p>
        <a routerLink="/">Go to the start page</a>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthenticationPage {
  protected readonly store = inject(AuthenticationStore);
}
