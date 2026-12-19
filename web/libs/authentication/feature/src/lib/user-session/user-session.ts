import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  InjectionToken,
} from '@angular/core';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { SessionBar } from '@kontorfish/authentication/ui';

/** Opens a page by loading it from the server, which drops everything the app holds in memory. */
export const LOAD_PAGE = new InjectionToken<(url: string) => void>(
  'LOAD_PAGE',
  {
    providedIn: 'root',
    factory: () => {
      const window = inject(DOCUMENT).defaultView;
      return (url) => {
        // Back could otherwise bring the old page back as it was, from the browser's back/forward cache.
        window?.addEventListener('pageshow', ({ persisted }) => {
          if (persisted) window.location.reload();
        });
        window?.location.assign(url);
      };
    },
  },
);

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
