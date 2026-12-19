import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { SessionBar } from '@kontorfish/authentication/ui';

/** Shown above every page while a User is signed in. */
@Component({
  selector: 'kf-user-session',
  imports: [SessionBar],
  template: `
    @if (store.status() === 'signedIn') {
      <kf-session-bar
        [email]="store.email()"
        [signingOut]="store.signingOut()"
        [signOutFailed]="store.signOutFailed()"
        (signOut)="signOut()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserSession {
  protected readonly store = inject(AuthenticationStore);
  private readonly router = inject(Router);

  protected async signOut(): Promise<void> {
    if (await this.store.signOut()) {
      await this.router.navigateByUrl('/sign-in');
    }
  }
}
