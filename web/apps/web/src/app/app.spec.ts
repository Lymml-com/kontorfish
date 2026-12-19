import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';

describe('App in the browser', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the health page at / with the answer of the API on the page's origin", async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL) =>
      Response.json({
        status: 'healthy',
        databaseReachable: true,
        migrationsApplied: true,
        version: '1.2.3',
      }),
    );
    vi.stubGlobal('fetch', fetch);
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const fixture = TestBed.createComponent(App);
    const page: HTMLElement = fixture.nativeElement;

    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();

    expect(page.querySelector('h1')?.textContent).toBe('Kontorfish');
    expect(
      page.querySelector('[data-testid=health-status]')?.textContent?.trim(),
    ).toBe('Healthy');
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      `${document.location.origin}/api/health`,
    ]);
  });
});
