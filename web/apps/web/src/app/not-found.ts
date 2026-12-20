import {
  ChangeDetectionStrategy,
  Component,
  inject,
  RESPONSE_INIT,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { injectTranslate } from '@kontorfish/shared/ui';
import { appTranslations } from './translations/app.translations';

@Component({
  selector: 'kf-not-found',
  imports: [RouterLink],
  template: `
    <h2>{{ t('pageNotFound') }}</h2>
    <a routerLink="/">{{ t('goToStart') }}</a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {
  protected readonly t = injectTranslate(appTranslations);

  constructor() {
    const response = inject(RESPONSE_INIT, { optional: true });
    // After another navigation, the server answers with a redirect to this page instead, which needs its own status.
    const isRequestedPage =
      !inject(Router).currentNavigation()?.previousNavigation;
    if (response && isRequestedPage) response.status = 404;
  }
}
