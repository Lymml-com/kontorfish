# Web agent guide

Angular SSR app in an Nx workspace. Layering and state follow [ADR 0005](../docs/adr/0005-code-structure.md); the generated API client and tooling follow [ADR 0007](../docs/adr/0007-api-contract-and-web-tooling.md). Commands, layout and the dependency rules between tags are in [`README.md`](README.md). Run everything from `web/`.

The health feature (`libs/health/*`) is the reference: copy its shape.

## Adding a feature

1. **Contract.** If the feature needs a new endpoint, add it in the backend first, then run `npm run contract:generate` and commit the regenerated `libs/api-client`. Nothing under `libs/api-client/src/lib/generated` is edited by hand.
2. **Libraries.** Generate three libraries for the feature `<name>`, each with exactly one type tag:
   ```sh
   npx nx g @nx/angular:library --directory=libs/<name>/data-access --name=<name>-data-access --tags=type:data-access,scope:<name> --prefix=kf
   npx nx g @nx/angular:library --directory=libs/<name>/ui          --name=<name>-ui          --tags=type:ui,scope:<name> --prefix=kf
   npx nx g @nx/angular:library --directory=libs/<name>/feature     --name=<name>-feature     --tags=type:feature,scope:<name> --prefix=kf
   ```
   Check that each got a `@kontorfish/<name>/<type>` path in `tsconfig.base.json`.
3. **Store (data-access).** An NgRx SignalStore that wraps the generated service and turns its responses and errors into the state the page shows, like `HealthStore`. Features use the API only through their store; apart from the app-wide setup in `libs/shared/data-access`, stores are the only importers of `@kontorfish/api-client`. Wrap loads that server-side rendering must wait for in `PendingTasks`. Test it with Vitest and `HttpTestingController` (`health.store.spec.ts`).
4. **ui component.** Inputs and outputs only: no store, no services, no HTTP, like `HealthStatus`. It declares its own view type instead of importing the store's.
5. **Feature component.** Reads the store and passes its signals to the ui component, like `HealthPage`. **Provide the store on the route** (`providers: [XStore]` in the feature's routes), never in the component's own `providers`: a component's own providers win over the fake a story or test supplies.
6. **Route.** Add a lazy `loadChildren` entry in `apps/web/src/app/app.routes.ts`.
7. **Stories.** Next to each component, `<component>.stories.ts` (see below).
8. **Checks.** Lint, format check, unit tests, story tests and build all pass (commands in `README.md`).

## Stories

One Storybook for the workspace lives in `storybook/` and picks up every `libs/**/*.stories.ts`. Stories use CSF Next: `import preview from '#storybook/preview'`, then `preview.meta({...})` and `meta.story({...})`. Every story with a `play` function is a Vitest interaction test (`npm run test:storybook`, headless Chromium), so give each story a `play` that asserts what the user sees.

- **ui component:** one story per state, driven by `args` (`health-status.stories.ts`). Outputs become `fn()` spies in `args`, so a `play` can assert them.
- **Feature component with a fake store** (the default): provide a fake through `moduleMetadata({ providers: [{ provide: XStore, useValue: fake }] })`. The fake has the store's signals and `fn()` methods (`health-page.stories.ts`, `Healthy`, `Unhealthy`, `CheckAgain`).
- **Feature component against mocked HTTP:** when the store's own mapping of responses is what the story is about, use the real store with `applicationConfig({ providers: [provideApi()] })` and `moduleMetadata({ providers: [XStore] })`, and mock the request in `beforeEach: ({ msw }) => msw.use(...)` with the generated handlers from `@kontorfish/api-client/mocks` (`UnhealthyFromApi`). Requests without a handler pass through.

Stories may import `@kontorfish/api-client/mocks` and `#storybook/preview` despite the layer rules; lint allows that only in `*.stories.ts` and still rejects the main `@kontorfish/api-client` entry there. Vitest strips types without checking them, so run `npx nx typecheck storybook` after editing stories.

If story tests fail with "needs to be compiled using the JIT compiler" or Vite reports "optimized dependencies changed", a newly imported package was not pre-bundled: add it to `optimizeDeps.include` in `storybook/.storybook/main.ts`, and delete `node_modules/.cache/storybook` once.

Storybook and the story tests need neither the .NET SDK nor Docker. The story tests need Playwright's Chromium once per machine: `npx playwright install chromium`.
