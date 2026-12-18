import { DOCUMENT } from '@angular/common';
import {
  HTTP_TRANSFER_CACHE_ORIGIN_MAP,
  HttpInterceptorFn,
  provideHttpClient,
  withFetch,
  withInterceptors,
} from '@angular/common/http';
import {
  EnvironmentProviders,
  inject,
  InjectionToken,
  makeEnvironmentProviders,
  REQUEST,
} from '@angular/core';

/** Where the API lives. The generated domain clients request relative `/api/...` paths. */
const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).location.origin,
});

// Runs before Angular's transfer cache, so server and browser cache the same absolute URL.
const apiBaseUrlInterceptor: HttpInterceptorFn = (request, next) =>
  request.url.startsWith('/api/')
    ? next(request.clone({ url: `${inject(API_BASE_URL)}${request.url}` }))
    : next(request);

/**
 * HttpClient for every domain's API client. In the browser the API is served under `/api` on
 * the same origin as the page, so no CORS is involved.
 */
export function provideApi(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(withFetch(), withInterceptors([apiBaseUrlInterceptor])),
  ]);
}

/**
 * Server-side rendering calls the API at its internal address. The origin map stores those
 * responses under the page's origin, so the browser reuses them instead of fetching again.
 */
export function provideServerApi(internalApiUrl: string): EnvironmentProviders {
  const internalOrigin = new URL(internalApiUrl).origin;
  return makeEnvironmentProviders([
    { provide: API_BASE_URL, useValue: internalApiUrl.replace(/\/+$/, '') },
    {
      provide: HTTP_TRANSFER_CACHE_ORIGIN_MAP,
      useFactory: (): Record<string, string> => {
        const request = inject(REQUEST, { optional: true });
        return request ? { [internalOrigin]: new URL(request.url).origin } : {};
      },
    },
  ]);
}
