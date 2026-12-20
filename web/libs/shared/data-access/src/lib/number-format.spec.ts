import { REQUEST, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NUMBER_FORMAT } from './number-format';

/** The format a page is rendered with, and the one the browser then uses for it. */
function render(acceptLanguage: string | null) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: REQUEST,
        useValue: { headers: new Map([['accept-language', acceptLanguage]]) },
      },
    ],
  });
  const server = TestBed.inject(NUMBER_FORMAT);
  const transferred = TestBed.inject(TransferState);

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: TransferState, useValue: transferred }],
  });
  return { server, browser: TestBed.inject(NUMBER_FORMAT) };
}

const browserPrefers = (language: string) =>
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);

afterEach(() => vi.restoreAllMocks());

describe('NUMBER_FORMAT', () => {
  it.each([
    ['de-DE', 'pointComma'],
    // Other numbers than amounts have a space there.
    ['de-AT', 'pointComma'],
    ['de-CH', 'apostrophePoint'],
    ['en-US', 'commaPoint'],
    ['en-IN', 'commaPoint'],
    ['es-ES', 'pointComma'],
    ['fr-FR', 'spaceComma'],
    ['sv', 'spaceComma'],
    // Has digits of its own.
    ['ar-EG', 'commaPoint'],
    ['fr;q=0.5, en', 'commaPoint'],
    ['', 'commaPoint'],
    [null, 'commaPoint'],
  ])(
    'is the usual one for amounts in %j, in the rendered page and in the browser',
    (acceptLanguage, format) => {
      browserPrefers('sv');

      expect(render(acceptLanguage)).toEqual({
        server: format,
        browser: format,
      });
    },
  );

  it("follows the browser in a page the server didn't render", () => {
    browserPrefers('de-CH');

    expect(TestBed.inject(NUMBER_FORMAT)).toBe('apostrophePoint');
  });
});
