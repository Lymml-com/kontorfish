import { destroyPlatform } from '@angular/core';

describe('the browser entry point', () => {
  beforeEach(() => {
    vi.resetModules();
    // The test setup's platform would be reused for the app.
    destroyPlatform();
  });

  afterEach(() => {
    destroyPlatform();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts the app in the kf-root element of the page', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        status: 'healthy',
        databaseReachable: true,
        migrationsApplied: true,
        version: '1.2.3',
      }),
    );
    document.body.innerHTML = '<kf-root></kf-root>';

    await import('./main');

    await vi.waitFor(() =>
      expect(
        document
          .querySelector('kf-root [data-testid=health-status]')
          ?.textContent?.trim(),
      ).toBe('Healthy'),
    );
  });

  it('logs why the app could not start', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await import('./main');

    await vi.waitFor(() =>
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('"kf-root" did not match'),
        }),
      ),
    );
  });
});
