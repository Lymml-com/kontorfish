import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { SessionBar } from '@kontorfish/authentication/ui';
import { LOAD_PAGE } from '@kontorfish/shared/data-access';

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
  private readonly loadPage = inject(LOAD_PAGE);

  protected async signOut(): Promise<void> {
    if (await this.store.signOut()) {
      // Not through the router: stores may still hold the User's data.
      this.loadPage('/sign-in');
    }
  }
}
