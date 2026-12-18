# Web

Angular web app with server-side rendering, in an Nx workspace ([ADR 0002](../docs/adr/0002-tech-stack.md), [ADR 0005](../docs/adr/0005-code-structure.md), [ADR 0007](../docs/adr/0007-api-contract-and-web-tooling.md)). Nx manages `web/` only; the backend uses the `dotnet` CLI. To add a feature, follow [`CLAUDE.md`](CLAUDE.md).

| Path                      | Contents                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| `apps/web`                | The Angular SSR app. `src/server.ts` is the Express server that renders pages.                  |
| `libs/api-client`         | The API client and MSW handlers generated from the OpenAPI contract (`type:api-client`).        |
| `libs/shared/data-access` | App-wide API setup: HttpClient and the API base URL for browser and server.                     |
| `libs/health/*`           | The health page at `/`: `feature` (page), `ui` (status component), `data-access` (SignalStore). |
| `tools/contract.mjs`      | Regenerates and checks the API contract.                                                        |
| `storybook`               | The workspace Storybook: config, MSW worker and the story test setup.                           |

## Prerequisites

- Node 24 (`.nvmrc`; `nvm use` picks it up) and the npm that ships with it.
- Once per clone, from `web/`: `npm ci`.
- Storybook and the story tests need neither the .NET SDK nor Docker.

## Commands

Run from `web/`.

| What                                                            | Command                                                                                               |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Serve with SSR on http://localhost:4200                         | `npm start` (`nx serve web`)                                                                          |
| Run the whole stack (API, Postgres, web)                        | `dotnet run --project ../backend/Kontorfish.AppHost`, see [`backend/README.md`](../backend/README.md) |
| Lint (ESLint, including module boundaries)                      | `npm run lint` (`nx run-many -t lint`)                                                                |
| Format check (Prettier)                                         | `npm run format:check` (`nx format:check`)                                                            |
| Fix formatting                                                  | `npm run format` (`nx format:write`)                                                                  |
| Build (browser and server bundles into `dist/apps/web`)         | `npm run build` (`nx build web`)                                                                      |
| Unit tests (Vitest)                                             | `npm test` (`nx run-many -t test`)                                                                    |
| Storybook on http://localhost:4400                              | `npm run storybook`                                                                                   |
| Story interaction tests (Vitest, headless Chromium)             | `npm run test:storybook`; once per machine first `npx playwright install chromium`                    |
| Type-check the stories                                          | `npx nx typecheck storybook`                                                                          |
| Build the static Storybook into `dist/storybook`                | `npm run storybook:build`                                                                             |
| Run the production build                                        | `node dist/apps/web/server/server.mjs` (port from `PORT`, default 4000)                               |
| Regenerate the API contract and client (needs the .NET SDK)     | `npm run contract:generate`                                                                           |
| Check the committed contract is up to date (needs the .NET SDK) | `npm run contract:check`                                                                              |

## Rules

- TypeScript `strict` and Angular `strictTemplates` are on.
- ESLint uses the recommended TypeScript and Angular rule sets, with Prettier taking care of formatting.
- Every library gets one type tag. `@nx/enforce-module-boundaries` (in `eslint.config.mjs`) fails lint when a library imports a layer it may not use:

  | Tag                | May depend on                                 |
  | ------------------ | --------------------------------------------- |
  | `type:app`         | `type:feature`, `type:ui`, `type:data-access` |
  | `type:feature`     | `type:ui`, `type:data-access`                 |
  | `type:ui`          | `type:ui` only                                |
  | `type:data-access` | `type:data-access`, `type:api-client`         |
  | `type:api-client`  | nothing                                       |

- New libraries get Vitest through `nx.json` generator defaults (`vitest-analog`). The test run passes while there are no tests.

## API contract

The backend writes its OpenAPI document to `libs/api-client/openapi/kontorfish.json` on every `dotnet build` of `Kontorfish.Api`. Orval turns it into the client in `libs/api-client` ([ADR 0007](../docs/adr/0007-api-contract-and-web-tooling.md)). Both are committed. After changing an endpoint, run `npm run contract:generate` and commit the result; `npm run contract:check` regenerates both and fails if anything differs from what is committed (including uncommitted edits to those files).

## Calling the API

- Features never use `@kontorfish/api-client` directly: a `data-access` store wraps it (see `libs/health/data-access`).
- In the browser the client calls `/api` on the page's own origin, so no CORS is involved. The dev server proxies `/api` to `API_BASE_URL` (`apps/web/proxy.conf.mjs`).
- During server-side rendering the client calls the API's internal address from `API_BASE_URL` (set by Aspire; default `http://localhost:5180`, the API's own launch profile). Angular's HTTP transfer cache hands the responses to the browser, keyed by the page's origin (`libs/shared/data-access`), so the browser doesn't fetch them again. If the server sees a different origin than the browser (a proxy that rewrites `Host`), the browser simply fetches once more.
- The health store keeps rendering pending until its request has finished, so the server-rendered HTML already contains the status. A 503 from the API is shown as unhealthy with the API's details; an unreachable API, one that doesn't answer within 5 seconds, or any other error is shown as unhealthy with the API marked unreachable.
