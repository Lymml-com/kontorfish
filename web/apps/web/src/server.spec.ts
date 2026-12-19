import { destroyPlatform } from '@angular/core';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ReadableStream } from 'node:stream/web';

const pageWithHealth = /data-testid="health-status"[^>]*>\s*Healthy/;
const servers: Server[] = [];

async function listen(handler?: RequestListener): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function freePort(): Promise<string> {
  const { port } = new URL(await listen());
  const server = servers.pop() as Server;
  await new Promise((done) => server.close(done));
  return port;
}

/** Gives Angular's SSR engine what the server build generates: the routes, index page and app. */
async function provideBuildManifest(
  bootstrap = () => import('./main.server').then((main) => main.default),
) {
  const ssr = await import('@angular/ssr');
  const index = await readFile(join(import.meta.dirname, 'index.html'), 'utf8');
  ssr.ɵdestroyAngularServerApp();
  ssr.ɵsetAngularAppManifest({
    bootstrap,
    baseHref: '/',
    routes: [{ route: '/', renderMode: ssr.RenderMode.Server }],
    entryPointToBrowserMapping: undefined,
    assets: {
      'index.server.html': {
        size: index.length,
        hash: '',
        text: async () => index,
      },
    },
  } as unknown as Parameters<typeof ssr.ɵsetAngularAppManifest>[0]);
  ssr.ɵsetAngularAppEngineManifest({
    basePath: '/',
    allowedHosts: ['127.0.0.1'],
    supportedLocales: { 'en-US': '' },
    entryPoints: { '': async () => ssr },
  } as unknown as Parameters<typeof ssr.ɵsetAngularAppEngineManifest>[0]);
}

beforeEach(async () => {
  vi.resetModules();
  // The test setup's platform would be reused for rendering.
  destroyPlatform();
  // The server build defines this; without it Angular acts as if it were in the browser.
  vi.stubGlobal('ngServerMode', true);
  // Missing in jsdom; Angular streams the rendered page through it.
  vi.stubGlobal('ReadableStream', ReadableStream);
  const api = await listen((_, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        status: 'healthy',
        databaseReachable: true,
        migrationsApplied: true,
        version: '1.2.3',
      }),
    );
  });
  vi.stubEnv('API_BASE_URL', api);
});

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('createServerApp', () => {
  let browserFolder: string;

  beforeEach(async () => {
    browserFolder = await mkdtemp(join(tmpdir(), 'kontorfish-browser-'));
  });

  afterEach(() => rm(browserFolder, { recursive: true }));

  async function serve(): Promise<string> {
    const { createServerApp } = await import('./server-app');
    return listen(createServerApp(browserFolder));
  }

  it('renders the page with the answer of the API', async () => {
    await provideBuildManifest();

    const response = await fetch(await serve());

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/html');
    expect(await response.text()).toMatch(pageWithHealth);
  });

  it('serves the files of the browser build, cacheable for a year', async () => {
    await provideBuildManifest();
    await writeFile(join(browserFolder, 'main-ABC.js'), 'start()');

    const response = await fetch(`${await serve()}/main-ABC.js`);

    expect(await response.text()).toBe('start()');
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=31536000',
    );
  });

  it('renders / even if the browser build has an index.html', async () => {
    await provideBuildManifest();
    await writeFile(join(browserFolder, 'index.html'), 'not rendered');

    const response = await fetch(await serve());

    expect(await response.text()).toMatch(pageWithHealth);
  });

  it.each(['/no-such-page', '/media'])(
    'answers 404 for %s, which is neither a page nor a file',
    async (path) => {
      await provideBuildManifest();
      await mkdir(join(browserFolder, 'media'));

      const response = await fetch(`${await serve()}${path}`, {
        redirect: 'manual',
      });

      expect(response.status).toBe(404);
    },
  );

  it('answers 500 when rendering fails', async () => {
    await provideBuildManifest(() => Promise.reject(new Error('broken app')));

    const response = await fetch(await serve());

    expect(response.status).toBe(500);
  });
});

describe('the server entry point', () => {
  beforeEach(() => provideBuildManifest());

  it('listens on HOST and PORT when started, until SIGTERM', async () => {
    const port = await freePort();
    vi.stubEnv('HOST', '127.0.0.1');
    vi.stubEnv('PORT', port);
    // Set by the PM2 process manager; a test can't make this file the process's main module.
    vi.stubEnv('pm_id', '0');
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const exit = vi
      .spyOn(process, 'exit')
      .mockImplementation(() => undefined as never);
    const url = `http://127.0.0.1:${port}`;

    await import('./server');
    await vi.waitFor(() =>
      expect(log).toHaveBeenCalledWith(
        `Node Express server listening on ${url}`,
      ),
    );

    expect(await (await fetch(url)).text()).toMatch(pageWithHealth);

    process.emit('SIGTERM');

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    await expect(fetch(url)).rejects.toThrow();
  });

  it('gives the Angular CLI a request handler, without listening itself', async () => {
    const port = await freePort();
    vi.stubEnv('PORT', port);

    const { reqHandler } = await import('./server');
    const url = await listen(reqHandler as RequestListener);

    expect(await (await fetch(url)).text()).toMatch(pageWithHealth);
    expect(reqHandler).toHaveProperty('__ng_node_request_handler__', true);
    await expect(fetch(`http://127.0.0.1:${port}`)).rejects.toThrow();
  });
});
