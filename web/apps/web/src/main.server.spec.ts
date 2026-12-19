import { destroyPlatform, REQUEST } from '@angular/core';
import { renderApplication } from '@angular/platform-server';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

describe('server-side rendering', () => {
  let api: Server;

  beforeEach(async () => {
    api = createServer((req, res) => {
      const found = req.url === '/api/health';
      res.writeHead(found ? 200 : 404, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify(
          found
            ? {
                status: 'healthy',
                databaseReachable: true,
                migrationsApplied: true,
                version: '1.2.3',
              }
            : {},
        ),
      );
    });
    await new Promise<void>((done) => api.listen(0, '127.0.0.1', done));
    const { port } = api.address() as AddressInfo;
    vi.stubEnv('API_BASE_URL', `http://127.0.0.1:${port}`);
    // The server build defines this; without it Angular acts as if it were in the browser.
    vi.stubGlobal('ngServerMode', true);
    // The test setup's platform would be reused for rendering.
    destroyPlatform();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    api.closeAllConnections();
    api.close();
  });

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
