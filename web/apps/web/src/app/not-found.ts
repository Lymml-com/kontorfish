import {
  ChangeDetectionStrategy,
  Component,
  inject,
  RESPONSE_INIT,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'kf-not-found',
  imports: [RouterLink],
  template: `
    <h2>Page not found</h2>
    <a routerLink="/">Go to the start page</a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {
  constructor() {
    const response = inject(RESPONSE_INIT, { optional: true });
    // After another navigation, the server answers with a redirect to this page instead, which needs its own status.
    const isRequestedPage =
      !inject(Router).currentNavigation()?.previousNavigation;
    if (response && isRequestedPage) response.status = 404;
  }
}
