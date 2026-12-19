import {
  AngularNodeAppEngine,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express, { type Express } from 'express';

/** Serves the files in the browser build's folder and renders every other request with Angular. */
export function createServerApp(browserDistFolder: string): Express {
  const app = express();
  const angularApp = new AngularNodeAppEngine();

  app.use(
    express.static(browserDistFolder, {
      maxAge: '1y',
      index: false,
      redirect: false,
    }),
  );

  app.use('/**', (req, res, next) => {
    angularApp
      .handle(req)
      .then((response) =>
        response ? writeResponseToNodeResponse(response, res) : next(),
      )
      .catch(next);
  });

  return app;
}
