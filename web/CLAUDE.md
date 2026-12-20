# Web agent guide

Angular SSR app in an Nx workspace. Layering and state follow [ADR 0005](../docs/adr/0005-code-structure.md); the generated API clients and tooling follow [ADR 0007](../docs/adr/0007-api-contract-and-web-tooling.md) and [ADR 0008](../docs/adr/0008-api-client-per-domain-and-signals.md). Commands, layout and the dependency rules between tags are in [`README.md`](README.md). Run everything from `web/`.

The health feature (`libs/health/*`) is the reference: copy its shape. For a form that saves something, copy `libs/accounts/*`.

## Adding a feature

1. **Contract.** If the feature needs a new endpoint, add it in the backend first, tagged with the feature (`.WithTags("<Feature>")`), then run `npm run contract:generate` and commit `openapi/` and the regenerated `libs/<name>/api-client`. Nothing under `libs/*/api-client/src/lib/generated` is edited by hand.
2. **Libraries.** Generate the feature's libraries, each with exactly one type tag and the scope tag `scope:<name>`, where `<name>` is the feature's folder under `libs/` (lint derives the domains from those folders; only `shared` is not a domain):
   ```sh
   npx nx g @nx/angular:library --directory=libs/<name>/api-client  --name=<name>-api-client  --tags=type:api-client,scope:<name> --prefix=kf --unitTestRunner=none
   npx nx g @nx/angular:library --directory=libs/<name>/data-access --name=<name>-data-access --tags=type:data-access,scope:<name> --prefix=kf
   npx nx g @nx/angular:library --directory=libs/<name>/ui          --name=<name>-ui          --tags=type:ui,scope:<name> --prefix=kf
   npx nx g @nx/angular:library --directory=libs/<name>/feature     --name=<name>-feature     --tags=type:feature,scope:<name> --prefix=kf
   ```
   Check that each got a `@kontorfish/<name>/<type>` path in `tsconfig.base.json`. For the api-client, replace the generated sources with an `src/index.ts` and `src/mocks.ts` like `libs/health/api-client`, add a `@kontorfish/<name>/api-client/mocks` path, and add an entry `<name>: domain('<Feature>', 'libs/<name>/api-client')` to `orval.config.ts`. Then run `npm run contract:generate`.
3. **Store (data-access).** An NgRx SignalStore that wraps the generated client and turns its responses and errors into the state the page shows, like `HealthStore`. Features use the API only through their store; stores are the only importers of `@kontorfish/<name>/api-client`, and only of their own domain's (lint enforces the scope). Read data through the generated `httpResource` functions (`get<Op>Resource`, default): the resource keeps server-side rendering waiting until it has answered, and its request options set things like a `timeout`. Use the generated service's Observable methods only when the store needs RxJS (combining or cancelling streams) or writes; wrap such loads that SSR must wait for in `PendingTasks`. Test the store with Vitest and `HttpTestingController` (`health.store.spec.ts`); call `TestBed.tick()` after injecting it so the resource sends its request. `HttpTestingController` never times out, so test a timeout through `withFetch()` and a stubbed `fetch` (the last test there).
4. **ui component.** Inputs and outputs only: no store, no services, no HTTP, like `HealthStatus`. It declares its own view type instead of importing the store's.
5. **Feature component.** Reads the store and passes its signals to the ui component, like `HealthPage`. **Provide the store on the route** (`providers: [XStore]` in the feature's routes), never in the component's own `providers`: a component's own providers win over the fake a story or test supplies. The store then outlives the page, so a page that shows a User's data loads it anew in its constructor and never shows an earlier visit's, like `OverviewPage`: give the resource new parameters, because `reload()` keeps the old value and does nothing while a request is running. The exception to providing it on the route is `AuthenticationStore`: the app provides it, because the session matters on every route.
6. **Route.** Add a lazy `loadChildren` entry in `apps/web/src/app/app.routes.ts`, among the children of the route that spreads `requireSignIn` and before `**`. A page outside it is visible without signing in. Authentication's routes load their page lazily themselves, because the app imports that library for the session bar anyway.
7. **Stories.** Next to each component, `<component>.stories.ts` (see below).
8. **Checks.** Lint, format check, unit tests, story tests and build all pass (commands in `README.md`).

## Stories

One Storybook for the workspace lives in `storybook/` and picks up every `libs/**/*.stories.ts`. Stories use CSF Next: `import preview from '#storybook/preview'`, then `preview.meta({...})` and `meta.story({...})`. Every story with a `play` function is a Vitest interaction test (`npm run test:storybook`, headless Chromium), so give each story a `play` that asserts what the user sees.

- **ui component:** one story per state, driven by `args` (`health-status.stories.ts`). Outputs become `fn()` spies in `args`, so a `play` can assert them.
- **Feature component with a fake store** (the default): provide a fake through `moduleMetadata({ providers: [{ provide: XStore, useValue: fake }] })`. The fake has the store's signals and `fn()` methods (`health-page.stories.ts`, `Healthy`, `Unhealthy`, `CheckAgain`).
- **Feature component against mocked HTTP:** when the store's own mapping of responses is what the story is about, use the real store with `applicationConfig({ providers: [provideApi()] })` and `moduleMetadata({ providers: [XStore] })`, and mock the request in `beforeEach: ({ msw }) => msw.use(...)` with the generated handlers from `@kontorfish/<name>/api-client/mocks` (`UnhealthyFromApi`). Requests without a handler pass through.

Stories may import their own domain's `@kontorfish/<name>/api-client/mocks` and `#storybook/preview` despite the layer rules; lint allows that only in `*.stories.ts` and still rejects the main `@kontorfish/<name>/api-client` entry there. Vitest strips types without checking them, so run `npx nx typecheck storybook` after editing stories.

If story tests fail with "needs to be compiled using the JIT compiler" or Vite reports "optimized dependencies changed", a newly imported package was not pre-bundled: add it to `optimizeDeps.include` in `storybook/.storybook/main.ts`, and delete `node_modules/.cache/storybook` once.

Storybook and the story tests need neither the .NET SDK nor Docker. The story tests need Playwright's Chromium once per machine: `npx playwright install chromium`.
