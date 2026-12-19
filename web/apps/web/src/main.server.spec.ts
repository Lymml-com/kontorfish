import { REQUEST } from '@angular/core';
import { renderApplication } from '@angular/platform-server';
import { setUpServerRendering } from './testing/server-rendering';

describe('server-side rendering', () => {
  beforeEach(setUpServerRendering);

  it('puts the answer of the API at API_BASE_URL in the HTML', async () => {
    // Imported here because API_BASE_URL is read when the module loads.
    const { default: bootstrap } = await import('./main.server');

    const html = await renderApplication(bootstrap, {
      document: '<html><body><kf-root></kf-root></body></html>',
      url: 'https://finance.example/',
      allowedHosts: ['finance.example'],
      platformProviders: [
        { provide: REQUEST, useValue: new Request('https://finance.example/') },
      ],
    });

    expect(html).toContain('<h1>Kontorfish</h1>');
    expect(html).toMatch(/data-testid="health-status"[^>]*>\s*Healthy/);
    expect(html).toMatch(/data-testid="version"[^>]*>1\.2\.3</);
  });
});
