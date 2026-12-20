import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink, UrlTree } from '@angular/router';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import {
  authenticationTranslations,
  CredentialsForm,
} from '@kontorfish/authentication/ui';
import { LOAD_PAGE } from '@kontorfish/shared/data-access';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { RETURN_TO, toReturnAddress } from '../return-address';

/**
 * Both `/sign-up` and `/sign-in`. The instance decides which form it shows, not the path: sign-up can close while
 * the page is open. Once the visitor is signed in, it leads them to the page they opened.
 */
@Component({
  selector: 'kf-authentication-page',
  imports: [RouterLink, CredentialsForm],
  template: `
    @switch (store.status()) {
      @case ('loading') {
        <p role="status">{{ shared('loading') }}</p>
      }
      @case ('unreachable') {
        <p role="alert">{{ t('unreachable') }}</p>
        <button type="button" (click)="store.load()">
          {{ shared('tryAgain') }}
        </button>
      }
      @case ('noUser') {
        <kf-credentials-form
          action="signUp"
          [errors]="store.errors()"
          [submitting]="store.submitting()"
          (submitted)="store.signUp($event)"
        />
      }
      @case ('signedOut') {
        <kf-credentials-form
          action="signIn"
          [errors]="store.errors()"
          [submitting]="store.submitting()"
          (submitted)="store.signIn($event)"
        />
      }
      @case ('signedIn') {
        <p role="status">{{ t('signedIn') }}</p>
        <a [routerLink]="returnAddress()">{{ t('continue') }}</a>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthenticationPage {
  protected readonly t = injectTranslate(authenticationTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly store = inject(AuthenticationStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly loadPage = inject(LOAD_PAGE);

  constructor() {
    let startedWithoutUser = false;
    effect(() => {
      const status = this.store.status();
      if (status === 'loading') return;
      if (status !== 'signedIn') {
        startedWithoutUser = true;
        return;
      }
      // Both replace this page in the history, so that Back doesn't lead here.
      untracked(() => {
        const address = this.returnAddress();
        if (startedWithoutUser) {
          // The app started without the User's Preferences, so the page has to come from the server.
          this.loadPage(this.router.serializeUrl(address), { replace: true });
        } else {
          this.router.navigateByUrl(address, { replaceUrl: true });
        }
      });
    });
  }

  protected returnAddress(): UrlTree {
    const returnTo = this.route.snapshot.queryParamMap.get(RETURN_TO);
    return this.router.parseUrl(toReturnAddress(returnTo));
  }
}
