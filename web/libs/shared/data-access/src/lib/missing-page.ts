import { effect, inject, RESPONSE_INIT } from '@angular/core';
import { Router } from '@angular/router';

/**
 * For a page about something that may not exist: the server answers with status 404 once `missing` is true. Call it in
 * the page's constructor.
 */
export function answerNotFoundWhen(missing: () => boolean): void {
  const response = inject(RESPONSE_INIT, { optional: true });
  // After another navigation, the server answers with a redirect to this page instead, which needs its own status.
  const isRequestedPage =
    !inject(Router).currentNavigation()?.previousNavigation;
  if (!response || !isRequestedPage) return;
  effect(() => {
    if (missing()) response.status = 404;
  });
}
