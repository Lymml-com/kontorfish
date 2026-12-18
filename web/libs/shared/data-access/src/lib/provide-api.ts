import { DOCUMENT } from '@angular/common';
import {
  HTTP_TRANSFER_CACHE_ORIGIN_MAP,
  provideHttpClient,
  withFetch,
} from '@angular/common/http';
import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  REQUEST,
} from '@angular/core';
import {
  provideKontorfishBaseUrl,
  provideKontorfishBaseUrlResolver,
} from '@kontorfish/api-client';

/**
 * HttpClient and the API base URL for the browser: the API is served under `/api` on the
 * same origin as the page, so no CORS is involved.
 */
export function provideApi(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(withFetch()),
    provideKontorfishBaseUrlResolver(() => inject(DOCUMENT).location.origin),
  ]);
}

/**
 * Server-side rendering calls the API at its internal address. The origin map stores those
 * responses under the page's origin, so the browser reuses them instead of fetching again.
 */
export function provideServerApi(internalApiUrl: string): EnvironmentProviders {
  const internalOrigin = new URL(internalApiUrl).origin;
  return makeEnvironmentProviders([
    provideKontorfishBaseUrl(internalApiUrl),
    {
      provide: HTTP_TRANSFER_CACHE_ORIGIN_MAP,
      useFactory: (): Record<string, string> => {
        const request = inject(REQUEST, { optional: true });
        return request ? { [internalOrigin]: new URL(request.url).origin } : {};
      },
    },
  ]);
}
