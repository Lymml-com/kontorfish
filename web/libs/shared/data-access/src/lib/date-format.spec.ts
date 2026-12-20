import { REQUEST, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DATE_FORMAT } from './date-format';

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
  const server = TestBed.inject(DATE_FORMAT);
  const transferred = TestBed.inject(TransferState);

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: TransferState, useValue: transferred }],
  });
  return { server, browser: TestBed.inject(DATE_FORMAT) };
}

const browserPrefers = (language: string) =>
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);

afterEach(() => vi.restoreAllMocks());

describe('DATE_FORMAT', () => {
  it.each([
    ['de-DE', 'dayMonthYearPoint'],
    ['de-AT', 'dayMonthYearPoint'],
    // Writes spaces after the points.
    ['cs', 'dayMonthYearPoint'],
    ['en-US', 'monthDayYearSlash'],
    ['en-GB', 'dayMonthYearSlash'],
    ['en-DE', 'dayMonthYearSlash'],
    ['fr-FR', 'dayMonthYearSlash'],
    // Writes hyphens, as in 31-12-2026.
    ['nl', 'dayMonthYearSlash'],
    ['sv', 'yearMonthDay'],
    // Writes 2026. 12. 31.
    ['hu', 'yearMonthDay'],
    // Writes 2026/12/31.
    ['ja', 'yearMonthDay'],
    // Have digits or a calendar of their own.
    ['ar-EG', 'dayMonthYearSlash'],
    ['th', 'dayMonthYearSlash'],
    ['fa', 'yearMonthDay'],
    ['fr;q=0.5, en', 'monthDayYearSlash'],
    ['', 'monthDayYearSlash'],
    [null, 'monthDayYearSlash'],
  ])(
    'is the closest to what is usual in %j, in the rendered page and in the browser',
    (acceptLanguage, format) => {
      browserPrefers('sv');

      expect(render(acceptLanguage)).toEqual({
        server: format,
        browser: format,
      });
    },
  );

  it("follows the browser in a page the server didn't render", () => {
    browserPrefers('en-GB');

    expect(TestBed.inject(DATE_FORMAT)).toBe('dayMonthYearSlash');
  });
});
