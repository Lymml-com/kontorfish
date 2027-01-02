import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import {
  ApplicationRef,
  Provider,
  REQUEST,
  TransferState,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  AUTOMATIC_CURRENCY_DISPLAY,
  AUTOMATIC_CURRENCY_POSITION,
  AUTOMATIC_DATE_FORMAT,
  AUTOMATIC_LANGUAGE,
  AUTOMATIC_NUMBER_FORMAT,
  AUTOMATIC_TIME_ZONE,
  CURRENCY_DISPLAY,
  CURRENCY_POSITION,
  DATE_FORMAT,
  FIRST_DAY_OF_WEEK,
  LANGUAGE,
  NUMBER_FORMAT,
  TIME_ZONE,
} from '@kontorfish/shared/data-access';
import { loadPreferences } from './load-preferences';

type Answer = (request: TestRequest) => void;

/** Starts the app with what the API answers, or without asking it if there is no answer. */
async function start(providers: Provider[], answer?: Answer) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), ...providers],
  });
  const loaded = TestBed.runInInjectionContext(loadPreferences);
  const http = TestBed.inject(HttpTestingController);
  if (answer) answer(http.expectOne('/api/preferences'));
  await loaded;
  http.verify();
}

/** Renders a page on the server and returns what it hands to the browser. */
async function render(acceptLanguage: string, answer: Answer) {
  const headers = new Map([['accept-language', acceptLanguage]]);
  await start([{ provide: REQUEST, useValue: { headers } }], answer);
  return { provide: TransferState, useValue: TestBed.inject(TransferState) };
}

const applied = () => ({
  language: TestBed.inject(LANGUAGE),
  automaticLanguage: TestBed.inject(AUTOMATIC_LANGUAGE),
  numberFormat: TestBed.inject(NUMBER_FORMAT),
  automaticNumberFormat: TestBed.inject(AUTOMATIC_NUMBER_FORMAT),
  currencyPosition: TestBed.inject(CURRENCY_POSITION),
  automaticCurrencyPosition: TestBed.inject(AUTOMATIC_CURRENCY_POSITION),
  currencyDisplay: TestBed.inject(CURRENCY_DISPLAY),
  automaticCurrencyDisplay: TestBed.inject(AUTOMATIC_CURRENCY_DISPLAY),
  dateFormat: TestBed.inject(DATE_FORMAT),
  automaticDateFormat: TestBed.inject(AUTOMATIC_DATE_FORMAT),
  firstDayOfWeek: TestBed.inject(FIRST_DAY_OF_WEEK),
});

const germanDefaults = {
  language: 'de',
  numberFormat: 'pointComma',
  currencyPosition: 'after',
  currencyDisplay: 'symbol',
  dateFormat: 'dayMonthYearPoint',
  // Not derived from the browser.
  firstDayOfWeek: 'monday',
};

// The browser's own language differs from the one in the requests, so a result that the server didn't hand over shows.
beforeEach(() => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('fr-FR');
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
});

afterEach(() => vi.restoreAllMocks());

describe('what applies after loading the Preferences', () => {
  it.each([
    {
      acceptLanguage: 'en',
      chosen: {
        language: 'de',
        numberFormat: 'automatic',
        currencyPosition: 'after',
        currencyDisplay: 'automatic',
        dateFormat: 'automatic',
        firstDayOfWeek: 'monday',
      },
      expected: {
        language: 'de',
        automaticLanguage: 'en',
        numberFormat: 'commaPoint',
        automaticNumberFormat: 'commaPoint',
        currencyPosition: 'after',
        automaticCurrencyPosition: 'before',
        currencyDisplay: 'symbol',
        automaticCurrencyDisplay: 'symbol',
        dateFormat: 'monthDayYearSlash',
        automaticDateFormat: 'monthDayYearSlash',
        firstDayOfWeek: 'monday',
      },
    },
    {
      acceptLanguage: 'de-AT',
      chosen: {
        language: 'en',
        numberFormat: 'spaceComma',
        currencyPosition: 'automatic',
        currencyDisplay: 'code',
        dateFormat: 'yearMonthDay',
        firstDayOfWeek: 'sunday',
      },
      expected: {
        language: 'en',
        automaticLanguage: 'de',
        numberFormat: 'spaceComma',
        automaticNumberFormat: 'pointComma',
        currencyPosition: 'before',
        automaticCurrencyPosition: 'before',
        currencyDisplay: 'code',
        automaticCurrencyDisplay: 'symbol',
        dateFormat: 'yearMonthDay',
        automaticDateFormat: 'dayMonthYearPoint',
        firstDayOfWeek: 'sunday',
      },
    },
    {
      acceptLanguage: 'de-CH',
      chosen: {
        language: 'automatic',
        numberFormat: 'automatic',
        currencyPosition: 'automatic',
        currencyDisplay: 'automatic',
        dateFormat: 'automatic',
        firstDayOfWeek: 'saturday',
      },
      expected: {
        language: 'de',
        automaticLanguage: 'de',
        numberFormat: 'apostrophePoint',
        automaticNumberFormat: 'apostrophePoint',
        currencyPosition: 'before',
        automaticCurrencyPosition: 'before',
        currencyDisplay: 'code',
        automaticCurrencyDisplay: 'code',
        dateFormat: 'dayMonthYearPoint',
        automaticDateFormat: 'dayMonthYearPoint',
        firstDayOfWeek: 'saturday',
      },
    },
  ])(
    'is $expected for a browser in $acceptLanguage and the choice $chosen, in the rendered page and in the browser',
    async ({ acceptLanguage, chosen, expected }) => {
      const page = await render(acceptLanguage, (request) =>
        request.flush(chosen),
      );
      expect(applied()).toEqual(expected);

      await start([page]);
      expect(applied()).toEqual(expected);
    },
  );

  it('is handed to the browser even if the rendered page shows no amounts or dates', async () => {
    const page = await render('de-CH', (request) =>
      request.flush({
        language: 'automatic',
        numberFormat: 'automatic',
        currencyPosition: 'automatic',
        currencyDisplay: 'automatic',
        dateFormat: 'automatic',
      }),
    );

    await start([page]);

    expect(applied()).toMatchObject({
      numberFormat: 'apostrophePoint',
      currencyPosition: 'before',
      currencyDisplay: 'code',
      dateFormat: 'dayMonthYearPoint',
    });
  });

  it.each([
    ['the chosen one', 'Asia/Calcutta', 'Asia/Calcutta'],
    ["the device's if it is automatic", 'automatic', 'Pacific/Kiritimati'],
  ])(
    'is for the time zone %s, once the app has taken over the page',
    async (_, chosen, timeZone) => {
      const page = await render('en', (request) =>
        request.flush({
          language: 'automatic',
          numberFormat: 'automatic',
          currencyPosition: 'automatic',
          currencyDisplay: 'automatic',
          dateFormat: 'automatic',
          timeZone: chosen,
        }),
      );
      const options = new Intl.DateTimeFormat().resolvedOptions();
      vi.spyOn(
        Intl.DateTimeFormat.prototype,
        'resolvedOptions',
      ).mockReturnValue({ ...options, timeZone: 'Pacific/Kiritimati' });

      await start([page]);
      await TestBed.inject(ApplicationRef).whenStable();

      expect(TestBed.inject(TIME_ZONE)()).toBe(timeZone);
      expect(TestBed.inject(AUTOMATIC_TIME_ZONE)()).toBe('Pacific/Kiritimati');
    },
  );

  it('follows the browser if nobody is signed in, and weeks start on Monday', async () => {
    const page = await render('de', (request) =>
      request.flush(null, { status: 401, statusText: 'Unauthorized' }),
    );
    expect(applied()).toMatchObject(germanDefaults);

    await start([page]);
    expect(applied()).toMatchObject(germanDefaults);
  });

  describe.each<[string, Answer]>([
    [
      'the API is unreachable',
      (request) => request.error(new ProgressEvent('error')),
    ],
    [
      'the API fails',
      (request) =>
        request.flush(null, { status: 500, statusText: 'Server Error' }),
    ],
  ])('if %s while the page is rendered', (_, fail) => {
    it('follows the browser in the page, and is what the API answers once the app starts there', async () => {
      const page = await render('en', fail);
      expect(applied()).toMatchObject({
        language: 'en',
        numberFormat: 'commaPoint',
        firstDayOfWeek: 'monday',
      });

      await start([page], (request) =>
        request.flush({
          language: 'automatic',
          numberFormat: 'pointComma',
          currencyPosition: 'after',
          currencyDisplay: 'automatic',
          dateFormat: 'yearMonthDay',
          firstDayOfWeek: 'sunday',
        }),
      );
      expect(applied()).toMatchObject({
        language: 'en',
        numberFormat: 'pointComma',
        currencyPosition: 'after',
        dateFormat: 'yearMonthDay',
        firstDayOfWeek: 'sunday',
      });
    });

    it('follows the browser if it fails there too', async () => {
      const page = await render('de', fail);
      expect(applied()).toMatchObject(germanDefaults);

      await start([page], fail);

      expect(applied()).toMatchObject(germanDefaults);
    });
  });
});
