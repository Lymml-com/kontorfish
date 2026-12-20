import { REQUEST, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LANGUAGE } from './language';

describe('LANGUAGE', () => {
  /** The language a page is rendered in, and what the browser then uses for it. */
  function render(acceptLanguage: string | null) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: REQUEST,
          useValue: { headers: new Map([['accept-language', acceptLanguage]]) },
        },
      ],
    });
    const server = TestBed.inject(LANGUAGE);
    const transferred = TestBed.inject(TransferState);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: TransferState, useValue: transferred }],
    });
    return { server, browser: TestBed.inject(LANGUAGE) };
  }

  beforeEach(() => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('fr-FR');
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['de-AT', 'de-AT'],
    ['de-DE,de;q=0.9,en;q=0.8', 'de-DE'],
    ['en;q=0.5, de-CH ; q=0.8', 'de-CH'],
    ['de;q=0, en', 'en'],
    ['*, sv;q=0.5', 'sv'],
    ['not_a_language, xx, da;q=0.1', 'da'],
  ])(
    'is the one the browser prefers in %j, in the rendered page and in the browser',
    (acceptLanguage, language) => {
      expect(render(acceptLanguage)).toEqual({
        server: language,
        browser: language,
      });
    },
  );

  it.each([null, '', '*', ';q=1'])(
    "is English in a page requested with %j, and the browser's own once it runs there",
    (acceptLanguage) => {
      expect(render(acceptLanguage)).toEqual({
        server: 'en',
        browser: 'fr-FR',
      });
    },
  );
});
