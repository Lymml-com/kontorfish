import {
  HTTP_TRANSFER_CACHE_ORIGIN_MAP,
  HttpClient,
} from '@angular/common/http';
import { EnvironmentProviders, Provider, REQUEST } from '@angular/core';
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
