# Web

Angular web app with server-side rendering, in an Nx workspace ([ADR 0002](../docs/adr/0002-tech-stack.md), [ADR 0005](../docs/adr/0005-code-structure.md), [ADR 0007](../docs/adr/0007-api-contract-and-web-tooling.md)). Nx manages `web/` only; the backend uses the `dotnet` CLI.

| Path       | Contents                                                                       |
| ---------- | ------------------------------------------------------------------------------ |
| `apps/web` | The Angular SSR app. `src/server.ts` is the Express server that renders pages. |
| `libs/`    | Libraries, tagged by type (none yet).                                          |

## Prerequisites

- Node 24 (`.nvmrc`; `nvm use` picks it up) and the npm that ships with it.
- Once per clone, from `web/`: `npm ci`.

## Commands

Run from `web/`.

| What                                                    | Command                                                                                               |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Serve with SSR on http://localhost:4200                 | `npm start` (`nx serve web`)                                                                          |
| Run the whole stack (API, Postgres, web)                | `dotnet run --project ../backend/Kontorfish.AppHost`, see [`backend/README.md`](../backend/README.md) |
| Lint (ESLint, including module boundaries)              | `npm run lint` (`nx run-many -t lint`)                                                                |
| Format check (Prettier)                                 | `npm run format:check` (`nx format:check`)                                                            |
| Fix formatting                                          | `npm run format` (`nx format:write`)                                                                  |
| Build (browser and server bundles into `dist/apps/web`) | `npm run build` (`nx build web`)                                                                      |
| Unit tests (Vitest)                                     | `npm test` (`nx run-many -t test`)                                                                    |
| Run the production build                                | `node dist/apps/web/server/server.mjs` (port from `PORT`, default 4000)                               |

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
