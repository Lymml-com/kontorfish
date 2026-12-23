import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeGracefullyOnSignals } from './graceful-shutdown';
import { exitOnListenError } from './listen-error';

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const browserDistFolder = resolve(serverDistFolder, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

// Listens on PORT (default 4000) and HOST (all interfaces if unset; the image uses loopback).
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = Number(process.env['PORT'] || 4000);
  const host = process.env['HOST'];
  // Express 5 also calls this when listening fails; exitOnListenError handles that.
  const onListening = async (error?: Error) => {
    if (error) return;
    console.log(
      `Node Express server listening on http://${host ?? 'localhost'}:${port}`,
    );
    // Set when Nx waits for this server to be ready
    if (process.env['NX_READY_SIGNAL_SOCKET']) {
      try {
        // Function keeps TypeScript and bundlers from rewriting or bundling the import
        const load = new Function('s', 'return import(s)') as (
          s: string,
        ) => Promise<{ emitReadySignal(server: unknown): boolean }>;
        (await load('@nx/js/ready-signal')).emitReadySignal(server);
      } catch {
        // @nx/js isn't installed
      }
    }
  };
  const server = exitOnListenError(() =>
    host ? app.listen(port, host, onListening) : app.listen(port, onListening),
  );
  if (server) closeGracefullyOnSignals(server);
}

// Used by the Angular CLI for the dev server and during the build.
export const reqHandler = createNodeRequestHandler(app);
