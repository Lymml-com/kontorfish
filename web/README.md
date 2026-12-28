# Web

Angular web app with server-side rendering, in an Nx workspace ([ADR 0002](../docs/adr/0002-tech-stack.md), [ADR 0005](../docs/adr/0005-code-structure.md), [ADR 0007](../docs/adr/0007-api-contract-and-web-tooling.md), [ADR 0008](../docs/adr/0008-api-client-per-domain-and-signals.md)). Nx manages `web/` only; the backend uses the `dotnet` CLI. To add a feature, follow [`CLAUDE.md`](CLAUDE.md).

| Path                            | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                      | The Angular SSR app. `src/server.ts` is the Express server that renders pages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `libs/shared/data-access`       | App-wide setup for every domain: HttpClient and the API base URL for browser and server, the User's Preferences, the language of the texts and of the formats, how amounts and dates are shown, and the time zone that applies. Also what forms and pages of several domains share: saving and deleting (`withSaving`), loading the sections of a list of transactions in parts (`transactionSections`), and opening and leaving a page.                                                                                                      |
| `libs/shared/ui`                | How texts are translated, the texts that several domains use, how amounts are shown and read, how dates, time zones and intervals are shown, the field for a payee, how names are compared, the other Account of a transfer, how dialogs look and are opened, and the confirmation before something is deleted or saved anyway.                                                                                                                                                                                                               |
| `libs/health/*`                 | The health page at `/health`: `feature` (page), `ui` (status component), `data-access` (SignalStore), `api-client` (generated client and MSW handlers).                                                                                                                                                                                                                                                                                                                                                                                       |
| `libs/accounts/*`               | The User's Accounts: the overview at `/` and the forms for a new one at `/accounts/new` and an existing one at `/accounts/<id>/edit`. Same four libraries as health; the pages share one `AccountsStore`, which loads the list again after saving.                                                                                                                                                                                                                                                                                            |
| `libs/transactions/*`           | An Account's page with its balances and its upcoming and other transactions, whose payees link to their pages, at `/accounts/<id>`, and the form for a new transaction, at `/transactions/new` from the overview or `/accounts/<id>/transactions/new` with that Account chosen, and for an existing one at `/accounts/<id>/transactions/<id>/edit`, and for the starting balance at `/accounts/<id>/starting-balance/new` and `/accounts/<id>/starting-balance/edit`. Same four libraries as health; the pages share one `TransactionsStore`. |
| `libs/recurring-transactions/*` | The recurring transactions of the User's Workspace: the list at `/recurring-transactions`, linked from the overview, and the form for a new one at `/recurring-transactions/new` and for editing one at `/recurring-transactions/<id>/edit`. Same four libraries as health; the pages share one `RecurringTransactionsStore`.                                                                                                                                                                                                                 |
| `libs/payees/*`                 | The payees of the User's Workspace with how many transactions and recurring transactions name each, sorted by name and filtered in the browser: the list at `/payees`, linked from the overview, the page of each one with its totals, recurring transactions and transactions at `/payees/<id>`, and the page for renaming it or merging it into another one at `/payees/<id>/edit`. Same four libraries as health; the list and the form share one `PayeesStore`, and a payee's page has its own `PayeePageStore`.                          |
| `libs/preferences/*`            | The User's Preferences at `/user/preferences`. Same four libraries as health.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `libs/authentication/*`         | Users and their session: the sign-up or sign-in form at `/sign-up` and `/sign-in`, and the bar with the sign-out button above every page. Same four libraries as health; `AuthenticationStore` says whether a User exists and who is signed in.                                                                                                                                                                                                                                                                                               |
| `openapi/kontorfish.json`       | The API's OpenAPI document, written by the backend build.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `orval.config.ts`               | Generates each domain's `api-client` from the OpenAPI document, one entry per domain.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `tools/contract.mjs`            | Regenerates and checks the API contract.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `tools/translations.mjs`        | Checks that every text exists in every language.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `storybook`                     | The workspace Storybook: config, MSW worker and the story test setup.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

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
| Check that every text exists in every language                  | `npm run translations:check`                                                                          |
| Build (browser and server bundles into `dist/apps/web`)         | `npm run build` (`nx build web`)                                                                      |
| Unit tests (Vitest)                                             | `npm test` (`nx run-many -t test`)                                                                    |
| Unit tests with coverage, as CI runs them                       | `npm run test:coverage` (report in `coverage/`, HTML in `coverage/index.html`)                        |
| Storybook on http://localhost:4400                              | `npm run storybook`                                                                                   |
| Story interaction tests (Vitest, headless Chromium)             | `npm run test:storybook`; once per machine first `npx playwright install chromium`                    |
| Type-check the specs and stories, which Vitest only strips      | `npm run typecheck` (`nx run-many -t typecheck`)                                                      |
| Build the static Storybook into `dist/storybook`                | `npm run storybook:build`                                                                             |
| Run the production build                                        | `node dist/apps/web/server/server.mjs` (port from `PORT`, default 4000)                               |
| Regenerate the API contract and client (needs the .NET SDK)     | `npm run contract:generate`                                                                           |
| Check the committed contract is up to date (needs the .NET SDK) | `npm run contract:check`                                                                              |

## Rules

- TypeScript `strict` and Angular `strictTemplates` are on.
- ESLint uses the recommended TypeScript and Angular rule sets, with Prettier taking care of formatting.
- Every library gets one type tag and one scope tag. `@nx/enforce-module-boundaries` (in `eslint.config.mjs`) fails lint when a library imports a layer it may not use:

  | Tag                | May depend on                                 |
  | ------------------ | --------------------------------------------- |
  | `type:app`         | `type:feature`, `type:ui`, `type:data-access` |
  | `type:feature`     | `type:ui`, `type:data-access`                 |
  | `type:ui`          | `type:ui` only                                |
  | `type:data-access` | `type:data-access`, `type:api-client`         |
  | `type:api-client`  | nothing                                       |

  | Tag              | May depend on                    |
  | ---------------- | -------------------------------- |
  | `scope:<domain>` | `scope:<domain>`, `scope:shared` |
  | `scope:shared`   | `scope:shared`                   |
  | (app, no scope)  | any scope                        |

  Every folder in `libs/` except `shared` is a domain, so a domain's libraries, including its `api-client` and MSW mocks, are only importable from the same domain.

- New libraries get Vitest through `nx.json` generator defaults (`vitest-analog`). The test run passes while there are no tests.

## Code coverage

`npm run test:coverage` runs every project's unit tests in one Vitest run (the root `vitest.config.mts`) and measures line coverage over `apps/*/src` and `libs/*/*/src`. Left out: specs, stories, `test-setup.ts`, code that only wires up Angular and Express (the entry points, `app.ts`, and the app's config and routes), the Orval-generated clients (`libs/*/api-client/src/lib/generated/`) and their MSW mocks (`libs/*/api-client/src/mocks.ts`). The Storybook tests are not measured. The script raises Node's memory limit, because one process holds an Angular compiler for every project, which is more than the default allows.

CI runs this command and shows the results of Vitest and the Storybook tests and the line coverage in the job summary and, on PRs, in a comment; failed tests are also annotated. The HTML coverage report is in the run's `test-report-web` artifact. The web job fails if line coverage is below `min-coverage` in `.github/workflows/_web.yml`, the only place the minimum is set.

## API contract

The backend writes its OpenAPI document to `openapi/kontorfish.json` on every `dotnet build` of `Kontorfish.Api`. Orval turns the endpoints of each OpenAPI tag into that domain's client in `libs/<domain>/api-client` (`orval.config.ts`, [ADR 0007](../docs/adr/0007-api-contract-and-web-tooling.md), [ADR 0008](../docs/adr/0008-api-client-per-domain-and-signals.md)). An endpoint that several domains need, such as `ListPayees`, has all their tags and is in all their clients. The document and the clients are committed and marked `linguist-generated`, so GitHub collapses them in diffs. After changing an endpoint, run `npm run contract:generate` and commit the result; `npm run contract:check` regenerates both and fails if anything differs from what is committed (including uncommitted edits to those files).

## Amounts

- The API sends and takes amounts as integers in the currency's minor unit ([ADR 0003](../docs/adr/0003-money-and-currencies.md)). Convert, add up and format them only with the functions in `libs/shared/ui/src/lib/money/money.ts`, which don't use floating-point arithmetic.
- Pages pass `MONEY_FORMAT` (`libs/shared/data-access`) to the components that show or read amounts. It combines `NUMBER_FORMAT`, `CURRENCY_POSITION` and `CURRENCY_DISPLAY`: each is what the User has chosen, otherwise what is usual in `FORMAT_LANGUAGE`.
- The sign always comes first, and a no-break space separates the currency from the amount, such as `-€ 1.234,56`. Show amounts with `white-space: nowrap`, because a line could still break after the sign.
- The form reads amounts strictly in the number format, with or without its thousands separators, and rejects everything else. It shows an example of the format.

## Dates

- A calendar day, such as a transaction's date, is text like `2026-12-31` and belongs to no time zone ([ADR 0012](../docs/adr/0012-balances-from-transactions.md)). Show it only with `formatDay` in `libs/shared/ui/src/lib/day/day.ts`, and never turn it into a `Date`, which would convert it.
- Pages pass `DATE_FORMAT` (`libs/shared/data-access`) to the components that show days: what the User has chosen, otherwise what comes closest to the usual format in `FORMAT_LANGUAGE`.

## Languages

- Texts are in English and German ([ADR 0013](../docs/adr/0013-languages-and-preferences.md)), translated by Transloco at runtime. [`CLAUDE.md`](CLAUDE.md#translations) explains how to add a domain's translations.
- `LANGUAGE` (`libs/shared/data-access`) is the language of the texts: the one the User has chosen in their Preferences, otherwise `AUTOMATIC_LANGUAGE`, the best match among the browser's languages or English. `FORMAT_LANGUAGE` is the browser's language for formatting, which may have no translation. Never derive one from the other.
- The app loads the Preferences before it starts (`loadPreferences`); for signed-out visitors, or if the API can't be reached, everything is automatic. If only the server couldn't load them, the browser asks again. If that fails too, an Account with a starting balance and a transaction are saved only once they could be loaded, because the time zone decides which day is today. They apply when a page is loaded from the server, so saving them, signing in and signing out do that (`LOAD_PAGE`). [`CLAUDE.md`](CLAUDE.md#adding-a-preference) explains how to add one.
- The server takes the browser's languages from the `Accept-Language` header and hands the results to the browser with the page, so both show the same.
- `TIME_ZONE` (`libs/shared/data-access`) is a signal with the time zone that applies, on the server and in the browser: the chosen one, otherwise `AUTOMATIC_TIME_ZONE`, the device's. The server takes the device's from the cookie `kontorfish-time-zone`, which the browser sets on every page, or uses UTC. The browser starts with the server's result and then follows the device: once the page is stable, when it is shown again and every 30 seconds. A resource whose request reads `TIME_ZONE()`, like those with balances, therefore reuses the rendered answer and loads again when the time zone changes. Before saving something that depends on the time zone, call `DeviceTimeZone.update()`, like `AccountsStore`.
- Translations are loaded before the pages that use them are shown, on the server and in the browser, so no text appears late or changes.

## Calling the API

- Features never use `@kontorfish/<domain>/api-client` directly: a `data-access` store of the same domain wraps it (see `libs/health/data-access`).
- Each client offers `httpResource` functions for reads (`getHealthResource`), which stores use by default, and an `HttpClient` service with Observable methods for when a store needs RxJS.
- The clients request relative `/api/...` paths; an interceptor from `provideApi()` / `provideServerApi()` (`libs/shared/data-access`) prefixes the base URL for every domain. In the browser that is the page's own origin, so no CORS is involved. The dev server proxies `/api` to `API_BASE_URL` (`apps/web/proxy.conf.mjs`).
- During server-side rendering the clients call the API's internal address from `API_BASE_URL` (set by Aspire; default `http://localhost:5180`, the API's own launch profile). Angular's HTTP transfer cache hands the responses to the browser, keyed by the page's origin (`libs/shared/data-access`), so the browser doesn't fetch them again. A resource that loads as soon as it is created needs `injectRenderedAddress` to start with such a response; otherwise the page shows "Loading…" for a moment. If the server sees a different origin than the browser (a proxy that rewrites `Host`), the browser simply fetches once more.
- Those calls carry the visitor's cookies and the page's protocol, and cookies that the API renews go back with the page. Rendered pages are sent with `Cache-Control: no-store`, so no cache can serve them to someone else or in another language. Keep nothing about a visitor in module-level variables: the server process renders pages for everyone.
- `requireSignIn` redirects signed-out visitors to `/sign-up` or `/sign-in` with the opened page in `returnTo`. On every navigation inside the app it asks the API whether the session still exists, because it may have expired or been ended in another tab; if so, it loads the page from the server, which redirects to the form. After signing in, the page to return to is loaded from the server too, in the User's language. Signing out loads `/sign-in` from the server instead of routing to it, so no store keeps the User's data in memory.
- The health store's resource keeps rendering pending until its request has finished, so the server-rendered HTML already contains the status. A 503 from the API is shown as unhealthy with the API's details; an unreachable API, one that doesn't answer within 5 seconds, or any other error is shown as unhealthy with the API marked unreachable.
