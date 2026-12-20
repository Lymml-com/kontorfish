import { REQUEST, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FORMAT_LANGUAGE, LANGUAGE } from './language';

/** What a page is rendered with, and what the browser then uses for it. */
function render(acceptLanguage: string | null) {
  const languages = () => ({
    language: TestBed.inject(LANGUAGE),
    formatLanguage: TestBed.inject(FORMAT_LANGUAGE),
  });
  TestBed.configureTestingModule({
    providers: [
      {
        provide: REQUEST,
        useValue: { headers: new Map([['accept-language', acceptLanguage]]) },
      },
    ],
  });
  const server = languages();
  const transferred = TestBed.inject(TransferState);

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: TransferState, useValue: transferred }],
  });
  return { server, browser: languages() };
}

const browserPrefers = (...languages: string[]) => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(languages[0]);
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
};

beforeEach(() => browserPrefers('fr-FR'));

afterEach(() => vi.restoreAllMocks());

describe('LANGUAGE', () => {
  it.each([
    ['de', 'de'],
    ['de-AT', 'de'],
    ['DE-ch', 'de'],
    ['en-GB,de;q=0.9', 'en'],
    ['fr-FR,fr;q=0.9,de;q=0.8,en;q=0.7', 'de'],
    ['en;q=0.5, de ; q=0.8', 'de'],
    ['de;q=0, en;q=0.1', 'en'],
    ['sv, *;q=0.5', 'en'],
    ['not_a_language, de;q=0.1', 'de'],
    ['', 'en'],
    [null, 'en'],
  ])(
    'is the best match among the languages in %j, in the rendered page and in the browser',
    (acceptLanguage, language) => {
      const { server, browser } = render(acceptLanguage);

      expect(server.language).toBe(language);
      expect(browser.language).toBe(language);
    },
  );

  it.each([
    [['fr-FR', 'de-DE', 'en'], 'de'],
    [['fr-FR'], 'en'],
  ])(
    "is the best match among the browser's %j in a page the server didn't render",
    (languages, language) => {
      browserPrefers(...languages);

      expect(TestBed.inject(LANGUAGE)).toBe(language);
    },
  );
});

describe('FORMAT_LANGUAGE', () => {
  it.each([
    ['de-AT', 'de-AT'],
    ['de-DE,de;q=0.9,en;q=0.8', 'de-DE'],
    ['en;q=0.5, de-CH ; q=0.8', 'de-CH'],
    ['de;q=0, en', 'en'],
    ['*, sv;q=0.5', 'sv'],
    ['not_a_language, xx, da;q=0.1', 'da'],
  ])(
    'is the one the browser prefers in %j, in the rendered page and in the browser',
    (acceptLanguage, formatLanguage) => {
      const { server, browser } = render(acceptLanguage);

      expect(server.formatLanguage).toBe(formatLanguage);
      expect(browser.formatLanguage).toBe(formatLanguage);
    },
  );

  it.each([null, '', '*', ';q=1'])(
    "is English in a page requested with %j, and the browser's own once it runs there",
    (acceptLanguage) => {
      const { server, browser } = render(acceptLanguage);

      expect(server.formatLanguage).toBe('en');
      expect(browser.formatLanguage).toBe('fr-FR');
    },
  );
});
