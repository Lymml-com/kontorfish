import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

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
