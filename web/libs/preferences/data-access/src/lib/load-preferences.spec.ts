import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { REQUEST, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  AUTOMATIC_LANGUAGE,
  AUTOMATIC_NUMBER_FORMAT,
  LANGUAGE,
  NUMBER_FORMAT,
} from '@kontorfish/shared/data-access';
import { loadPreferences } from './load-preferences';

/** Renders a page on the server, then starts the app in the browser with what the page carries. */
async function renderThenStart(
  acceptLanguage: string,
  answer: (request: TestRequest) => void,
) {
  const providers = [provideHttpClient(), provideHttpClientTesting()];
  const applied = () => ({
    language: TestBed.inject(LANGUAGE),
    automaticLanguage: TestBed.inject(AUTOMATIC_LANGUAGE),
    numberFormat: TestBed.inject(NUMBER_FORMAT),
    automaticNumberFormat: TestBed.inject(AUTOMATIC_NUMBER_FORMAT),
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
  const server = applied();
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
  return { server, browser: applied() };
}

describe('what applies after loading the Preferences', () => {
  it.each([
    {
      acceptLanguage: 'en',
      chosen: { language: 'de', numberFormat: 'automatic' },
      applied: {
        language: 'de',
        automaticLanguage: 'en',
        numberFormat: 'commaPoint',
        automaticNumberFormat: 'commaPoint',
      },
    },
    {
      acceptLanguage: 'de-AT',
      chosen: { language: 'en', numberFormat: 'spaceComma' },
      applied: {
        language: 'en',
        automaticLanguage: 'de',
        numberFormat: 'spaceComma',
        automaticNumberFormat: 'pointComma',
      },
    },
    {
      acceptLanguage: 'de-CH',
      chosen: { language: 'automatic', numberFormat: 'automatic' },
      applied: {
        language: 'de',
        automaticLanguage: 'de',
        numberFormat: 'apostrophePoint',
        automaticNumberFormat: 'apostrophePoint',
      },
    },
  ])(
    'is $applied for a browser in $acceptLanguage and the choice $chosen, in the rendered page and in the browser',
    async ({ acceptLanguage, chosen, applied }) => {
      const { server, browser } = await renderThenStart(
        acceptLanguage,
        (request) => request.flush(chosen),
      );

      expect(server).toEqual(applied);
      expect(browser).toEqual(applied);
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

    expect(server).toMatchObject({
      language: 'de',
      numberFormat: 'pointComma',
    });
    expect(browser).toEqual(server);
  });
});
