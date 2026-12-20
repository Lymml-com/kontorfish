import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { REQUEST, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AUTOMATIC_LANGUAGE, LANGUAGE } from '@kontorfish/shared/data-access';
import { loadPreferences } from './load-preferences';

/** Renders a page on the server, then starts the app in the browser with what the page carries. */
async function renderThenStart(
  acceptLanguage: string,
  answer: (request: TestRequest) => void,
) {
  const providers = [provideHttpClient(), provideHttpClientTesting()];
  const languages = () => ({
    language: TestBed.inject(LANGUAGE),
    automatic: TestBed.inject(AUTOMATIC_LANGUAGE),
  });
  TestBed.configureTestingModule({
    providers: [
      ...providers,
      {
        provide: REQUEST,
        useValue: { headers: new Map([['accept-language', acceptLanguage]]) },
      },
    ],
  });
  const loaded = TestBed.runInInjectionContext(loadPreferences);
  answer(TestBed.inject(HttpTestingController).expectOne('/api/preferences'));
  await loaded;
  const server = languages();
  const transferred = TestBed.inject(TransferState);

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      ...providers,
      { provide: TransferState, useValue: transferred },
    ],
  });
  await TestBed.runInInjectionContext(loadPreferences);
  TestBed.inject(HttpTestingController).verify();
  return { server, browser: languages() };
}

describe('the language after loading the Preferences', () => {
  it.each([
    ['en', 'de', 'de', 'en'],
    ['de-AT', 'en', 'en', 'de'],
    ['de-AT', 'automatic', 'de', 'de'],
  ])(
    'for a browser in %s and the choice %s is %s, in the rendered page and in the browser',
    async (acceptLanguage, choice, language, automatic) => {
      const { server, browser } = await renderThenStart(
        acceptLanguage,
        (request) => request.flush({ language: choice }),
      );

      expect(server).toEqual({ language, automatic });
      expect(browser).toEqual(server);
    },
  );

  it.each<[string, (request: TestRequest) => void]>([
    [
      'nobody is signed in',
      (request) =>
        request.flush(null, { status: 401, statusText: 'Unauthorized' }),
    ],
    [
      'the API is unreachable',
      (request) => request.error(new ProgressEvent('error')),
    ],
  ])('follows the browser if %s', async (_, answer) => {
    const { server, browser } = await renderThenStart('de', answer);

    expect(server.language).toBe('de');
    expect(browser.language).toBe('de');
  });
});
