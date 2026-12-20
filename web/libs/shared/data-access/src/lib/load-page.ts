import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

/**
 * Opens a page by loading it from the server, which drops everything the app holds in memory and applies the
 * Preferences. `replace` takes the current page out of the history. The URL must be one of this instance.
 */
export type LoadPage = (url: string, options?: { replace: boolean }) => void;

export const LOAD_PAGE = new InjectionToken<LoadPage>('LOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const window = inject(DOCUMENT).defaultView;
    return (url, { replace } = { replace: false }) => {
      // Back could otherwise bring the old page back as it was, from the browser's back/forward cache.
      window?.addEventListener('pageshow', ({ persisted }) => {
        if (persisted) window.location.reload();
      });
      if (replace) window?.location.replace(url);
      else window?.location.assign(url);
    };
  },
});
