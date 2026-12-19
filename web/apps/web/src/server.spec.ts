import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { Server, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ReadableStream } from 'node:stream/web';
import type { MockInstance } from 'vitest';
import { setUpServerRendering, startServer } from './testing/server-rendering';

const pageWithHealth = /data-testid="health-status"[^>]*>\s*Healthy/;
const servers: { close(): void }[] = [];

async function listen(handler: RequestListener): Promise<string> {
  const server = await startServer(handler);
  servers.push(server);
  return server.url;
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

beforeEach(() => {
  vi.resetModules();
  // Missing in jsdom; Angular streams the rendered page through it.
  vi.stubGlobal('ReadableStream', ReadableStream);
});
beforeEach(setUpServerRendering);

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.close();
  }
  vi.restoreAllMocks();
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
  const listenOnPort = Server.prototype.listen;
  let listening: MockInstance<(port: number, ...rest: unknown[]) => Server>;
  let log: MockInstance;

  beforeEach(async () => {
    await provideBuildManifest();
    vi.stubEnv('HOST', undefined);
    vi.stubEnv('PORT', undefined);
    listening = vi.spyOn(
      Server.prototype,
      'listen',
    ) as unknown as typeof listening;
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  /** Starts the server as the process's own; a test can't make this file the main module. */
  async function start(): Promise<Server> {
    vi.stubEnv('pm_id', '0'); // Set by the PM2 process manager.
    await import('./server');
    const server = listening.mock.results[0].value as Server;
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    return server;
  }

  it('listens on HOST and PORT when started, until SIGTERM', async () => {
    vi.stubEnv('HOST', '127.0.0.1');
    vi.stubEnv('PORT', '0'); // The system picks a free port.
    const exit = vi
      .spyOn(process, 'exit')
      .mockImplementation(() => undefined as never);

    const { address, port } = (await start()).address() as AddressInfo;
    const url = `http://127.0.0.1:${port}`;

    expect(address).toBe('127.0.0.1');
    expect(port).not.toBe(4000);
    expect(log).toHaveBeenCalledWith(
      'Node Express server listening on http://127.0.0.1:0',
    );
    expect(await (await fetch(url)).text()).toMatch(pageWithHealth);

    process.emit('SIGTERM');

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    await expect(fetch(url)).rejects.toThrow();
  });

  it('listens on port 4000 of every interface by default', async () => {
    // Takes a free port instead, because 4000 may be in use on this machine.
    listening.mockImplementation(function (this: Server, _port, ...rest) {
      return listenOnPort.call(this, 0, ...(rest as []));
    });

    const server = await start();
    servers.push(server);

    expect(listening).toHaveBeenCalledWith(4000, expect.any(Function));
    expect(log).toHaveBeenCalledWith(
      'Node Express server listening on http://localhost:4000',
    );
  });

  it('gives the Angular CLI a request handler, without listening itself', async () => {
    const { reqHandler } = await import('./server');

    expect(listening).not.toHaveBeenCalled();
    expect(reqHandler).toHaveProperty('__ng_node_request_handler__', true);
    const url = await listen(reqHandler as RequestListener);
    expect(await (await fetch(url)).text()).toMatch(pageWithHealth);
  });
});
