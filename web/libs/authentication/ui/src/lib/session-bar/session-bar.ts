import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectTranslate, sharedTranslations } from '@kontorfish/shared/ui';
import { authenticationTranslations } from '../translations/authentication.translations';

/** Who is signed in, the way to their Preferences, and the button that ends their session. */
@Component({
  selector: 'kf-session-bar',
  imports: [RouterLink],
  template: `
    <p data-testid="signed-in-user">
      {{ t('signedInAs', { email: email() ?? '' }) }}
    </p>
    <a routerLink="/user/preferences">{{ shared('preferences') }}</a>
    <button type="button" [disabled]="signingOut()" (click)="signOut.emit()">
      {{ t('signOut') }}
    </button>
    @if (signOutFailed()) {
      <p role="alert">
        {{ t('signOutFailed') }}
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

  protected readonly t = injectTranslate(authenticationTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
}
