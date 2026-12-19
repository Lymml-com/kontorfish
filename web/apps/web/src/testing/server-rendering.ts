import { destroyPlatform } from '@angular/core';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { healthyReport } from './healthy-report';

/** Starts a local HTTP server on a port the system picks. */
export async function startServer(handler: RequestListener) {
  const server = createServer(handler);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}

/**
 * Lets a test render on the server, with a stub API at API_BASE_URL that reports healthy. For
 * `beforeEach`, which calls the returned function after the test.
 */
export async function setUpServerRendering() {
  const api = await startServer((req, res) => {
    const found = req.url === '/api/health';
    res.writeHead(found ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(found ? healthyReport : {}));
  });
  vi.stubEnv('API_BASE_URL', api.url);
  // The server build defines this; without it Angular acts as if it were in the browser.
  vi.stubGlobal('ngServerMode', true);
  // The test setup's platform would be reused for rendering.
  destroyPlatform();

  return () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    api.close();
  };
}
