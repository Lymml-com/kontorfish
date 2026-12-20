import { DOCUMENT, isPlatformServer } from '@angular/common';
import {
  HTTP_TRANSFER_CACHE_ORIGIN_MAP,
  HttpErrorResponse,
  HttpHeaders,
  HttpInterceptorFn,
  HttpResourceRequest,
  HttpResponse,
  provideHttpClient,
  withFetch,
  withInterceptors,
} from '@angular/common/http';
import {
  EnvironmentProviders,
  inject,
  InjectionToken,
  makeEnvironmentProviders,
  PLATFORM_ID,
  REQUEST,
  RESPONSE_INIT,
} from '@angular/core';
import { tap } from 'rxjs';

/** Where the API lives. The generated domain clients request relative `/api/...` paths. */
const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).location.origin,
});

/** Sends a request that is certain to go to the API. Browsers add the session cookie themselves. */
const SEND_TO_API = new InjectionToken<HttpInterceptorFn>('SEND_TO_API', {
  providedIn: 'root',
  factory: () => (request, next) => next(request),
});

// Runs before Angular's transfer cache, so server and browser cache the same absolute URL.
const apiInterceptor: HttpInterceptorFn = (request, next) =>
  request.url.startsWith('/api/')
    ? inject(SEND_TO_API)(
        request.clone({ url: `${inject(API_BASE_URL)}${request.url}` }),
        next,
      )
    : next(request);

/** Server-side rendering calls the API as the visitor who asked for the page. */
const sendForVisitor: HttpInterceptorFn = (request, next) => {
  const page = inject(REQUEST, { optional: true });
  const pageResponse = inject(RESPONSE_INIT, { optional: true });
  if (!page) return next(request);

  // The protocol decides whether a cookie that the API renews is Secure (ADR 0011).
  const setHeaders: Record<string, string> = {
    'X-Forwarded-Proto': new URL(page.url).protocol.replace(':', ''),
  };
  const cookie = page.headers.get('cookie');
  if (cookie) setHeaders['Cookie'] = cookie;

  const passOnCookies = (headers: HttpHeaders) => {
    if (pageResponse) setCookies(pageResponse, headers.getAll('set-cookie'));
  };
  return next(request.clone({ setHeaders })).pipe(
    tap({
      next: (event) => {
        if (event instanceof HttpResponse) passOnCookies(event.headers);
      },
      error: (error) => {
        if (error instanceof HttpErrorResponse) passOnCookies(error.headers);
      },
    }),
  );
};

// Every API call of a page can renew the session. Repeating the cookie could exceed a proxy's header limit.
function setCookies(response: ResponseInit, cookies: string[] | null): void {
  const headers = (response.headers = new Headers(response.headers));
  const nameOf = (cookie: string) => cookie.split('=', 1)[0];
  for (const cookie of cookies ?? []) {
    const others = headers
      .getSetCookie()
      .filter((other) => nameOf(other) !== nameOf(cookie));
    headers.delete('Set-Cookie');
    for (const value of [...others, cookie]) {
      headers.append('Set-Cookie', value);
    }
  }
}

/**
 * For the `request` option of a resource that loads as soon as it is created. In the browser, it then starts with the
 * answer the server has rendered instead of loading for a moment: Angular looks for it under the absolute address, and
 * before any interceptor runs.
 */
export function injectRenderedAddress(): (
  request: HttpResourceRequest,
) => HttpResourceRequest {
  if (isPlatformServer(inject(PLATFORM_ID))) return (request) => request;
  const baseUrl = inject(API_BASE_URL);
  return (request) => ({ ...request, url: `${baseUrl}${request.url}` });
}

/**
 * HttpClient for every domain's API client. In the browser the API is served under `/api` on
 * the same origin as the page, so no CORS is involved.
 */
export function provideApi(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(withFetch(), withInterceptors([apiInterceptor])),
  ]);
}

/**
 * Server-side rendering calls the API at its internal address. The origin map stores those
 * responses under the page's origin, so the browser reuses them instead of fetching again.
 * The calls carry the visitor's cookies, and cookies that the API sets go back with the page.
 */
export function provideServerApi(internalApiUrl: string): EnvironmentProviders {
  const internalOrigin = new URL(internalApiUrl).origin;
  return makeEnvironmentProviders([
    { provide: API_BASE_URL, useValue: internalApiUrl.replace(/\/+$/, '') },
    { provide: SEND_TO_API, useValue: sendForVisitor },
    {
      provide: HTTP_TRANSFER_CACHE_ORIGIN_MAP,
      useFactory: (): Record<string, string> => {
        const request = inject(REQUEST, { optional: true });
        return request ? { [internalOrigin]: new URL(request.url).origin } : {};
      },
    },
  ]);
}
