import {
  HTTP_TRANSFER_CACHE_ORIGIN_MAP,
  HttpClient,
} from '@angular/common/http';
import {
  EnvironmentProviders,
  Provider,
  REQUEST,
  RESPONSE_INIT,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideApi, provideServerApi } from './provide-api';

/** Sends a GET through the configured HttpClient and returns the URL that went over the wire. */
async function requestedUrl(
  url: string,
  providers: (Provider | EnvironmentProviders)[],
): Promise<string> {
  const fetch = vi.fn(async (_url: RequestInfo | URL) => Response.json({}));
  vi.stubGlobal('fetch', fetch);
  TestBed.configureTestingModule({ providers });

  await firstValueFrom(TestBed.inject(HttpClient).get(url));

  expect(fetch).toHaveBeenCalledOnce();
  return String(fetch.mock.calls[0][0]);
}

afterEach(() => vi.unstubAllGlobals());

describe('provideApi', () => {
  it("sends API requests to the page's own origin", async () => {
    expect(await requestedUrl('/api/health', [provideApi()])).toBe(
      `${document.location.origin}/api/health`,
    );
  });

  it.each(['https://example.com/api/health', '/assets/logo.svg'])(
    'leaves %s alone, because it is not an API path',
    async (url) => {
      expect(
        await requestedUrl(url, [
          provideApi(),
          provideServerApi('http://api:8080'),
        ]),
      ).toBe(url);
    },
  );
});

describe('provideServerApi', () => {
  it.each(['http://api:8080', 'http://api:8080/'])(
    'sends API requests to the internal address %s',
    async (internalUrl) => {
      expect(
        await requestedUrl('/api/health', [
          provideApi(),
          provideServerApi(internalUrl),
        ]),
      ).toBe('http://api:8080/api/health');
    },
  );

  it("maps the internal origin to the page's, so the browser reuses the responses", () => {
    TestBed.configureTestingModule({
      providers: [
        provideServerApi('http://api:8080/'),
        {
          provide: REQUEST,
          useValue: new Request('https://finance.example/some/page?tab=1'),
        },
      ],
    });

    expect(TestBed.inject(HTTP_TRANSFER_CACHE_ORIGIN_MAP)).toEqual({
      'http://api:8080': 'https://finance.example',
    });
  });

  it('maps nothing when there is no page request', () => {
    TestBed.configureTestingModule({
      providers: [provideServerApi('http://api:8080')],
    });

    expect(TestBed.inject(HTTP_TRANSFER_CACHE_ORIGIN_MAP)).toEqual({});
  });
});

describe('provideServerApi, rendering a page for a visitor', () => {
  /** Renders the page for one visitor; `answers` are the API's, in order. */
  async function render(
    pageUrl: string,
    { cookie, url = '/api/health' }: { cookie?: string; url?: string } = {},
    answers: Response[] = [Response.json({})],
  ) {
    const fetch = vi.fn<typeof globalThis.fetch>();
    answers.forEach((answer) => fetch.mockResolvedValueOnce(answer));
    vi.stubGlobal('fetch', fetch);
    const page: ResponseInit = { headers: new Headers() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideApi(),
        provideServerApi('http://api:8080'),
        {
          provide: REQUEST,
          // Browsers forbid setting Cookie on a Request; on the server it is set.
          useValue: {
            url: pageUrl,
            headers: new Map(cookie ? [['cookie', cookie]] : []),
          },
        },
        { provide: RESPONSE_INIT, useValue: page },
      ],
    });
    const http = TestBed.inject(HttpClient);
    for (let i = 0; i < answers.length; i++) {
      await firstValueFrom(http.get(url)).catch(() => undefined);
    }
    const sent = new Map(
      Object.entries(
        (fetch.mock.calls[0][1]?.headers ?? {}) as Record<string, string>,
      ).map(([name, value]) => [name.toLowerCase(), value]),
    );
    return { sent, setCookies: (page.headers as Headers).getSetCookie() };
  }

  const renewing = (...cookies: string[]) => {
    const response = Response.json({});
    vi.spyOn(response, 'headers', 'get').mockReturnValue(
      new Headers(
        cookies.map((cookie): [string, string] => ['set-cookie', cookie]),
      ),
    );
    return response;
  };

  it("sends the visitor's own cookie and the page's protocol to the API", async () => {
    const first = await render('https://finance.example/', {
      cookie: 'session=first',
    });
    const second = await render('http://finance.example/', {
      cookie: 'session=second',
    });
    const signedOut = await render('http://finance.example/');

    expect(first.sent.get('cookie')).toBe('session=first');
    expect(first.sent.get('x-forwarded-proto')).toBe('https');
    expect(second.sent.get('cookie')).toBe('session=second');
    expect(second.sent.get('x-forwarded-proto')).toBe('http');
    expect(signedOut.sent.has('cookie')).toBe(false);
  });

  it.each(['https://example.com/api/health', '/assets/logo.svg'])(
    'keeps the cookie from %s, which is not the API',
    async (url) => {
      const { sent, setCookies } = await render(
        'https://finance.example/',
        { cookie: 'session=first', url },
        [renewing('tracker=1')],
      );

      expect(sent.has('cookie')).toBe(false);
      expect(setCookies).toEqual([]);
    },
  );

  it('hands the last version of every cookie the API renews to the visitor, also from errors', async () => {
    const unauthorized = new Response(null, { status: 401 });
    vi.spyOn(unauthorized, 'headers', 'get').mockReturnValue(
      new Headers([['set-cookie', 'session=3; path=/']]),
    );

    const { setCookies } = await render(
      'https://finance.example/',
      { cookie: 'session=first' },
      [
        renewing('session=1; path=/', 'other=1; path=/'),
        renewing('session=2; path=/'),
        unauthorized,
      ],
    );

    expect(setCookies).toEqual(['other=1; path=/', 'session=3; path=/']);
  });
});
