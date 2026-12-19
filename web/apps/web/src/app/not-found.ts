import {
  ChangeDetectionStrategy,
  Component,
  inject,
  RESPONSE_INIT,
} from '@angular/core';
import { RouterLink } from '@angular/router';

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
    if (response) response.status = 404;
  }
}
