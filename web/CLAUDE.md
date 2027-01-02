# Web agent guide

Angular SSR app in an Nx workspace. Layering and state follow [ADR 0005](../docs/adr/0005-code-structure.md); the generated API clients and tooling follow [ADR 0007](../docs/adr/0007-api-contract-and-web-tooling.md) and [ADR 0008](../docs/adr/0008-api-client-per-domain-and-signals.md). Commands, layout and the dependency rules between tags are in [`README.md`](README.md). Run everything from `web/`.

The health feature (`libs/health/*`) is the reference: copy its shape. For a form that saves something, copy `libs/accounts/*`; for one in a dialog, see [Forms in dialogs](#forms-in-dialogs).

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
3. **Store (data-access).** An NgRx SignalStore that wraps the generated client and turns its responses and errors into the state the page shows, like `HealthStore`. Features use the API only through their store; stores are the only importers of `@kontorfish/<name>/api-client`, and only of their own domain's (lint enforces the scope). The one exception is `loadPreferences`, which runs before the app starts and so before any store. Read data through the generated `httpResource` functions (`get<Op>Resource`, default): the resource keeps server-side rendering waiting until it has answered, and its request options set things like a `timeout`. Pass each request through `injectRenderedAddress()`, like `HealthStore`; otherwise the app replaces the server-rendered page with "Loading…" for a moment when it starts. Use the generated service's Observable methods only when the store needs RxJS (combining or cancelling streams) or writes; wrap such loads that SSR must wait for in `PendingTasks`. Test the store with Vitest and `HttpTestingController` (`health.store.spec.ts`); call `TestBed.tick()` after injecting it so the resource sends its request. `HttpTestingController` never times out, so test a timeout through `withFetch()` and a stubbed `fetch` (the last test there).
4. **ui component.** Inputs and outputs only: no store, no services, no HTTP, like `HealthStatus`. It declares its own view type instead of importing the store's.
5. **Feature component.** Reads the store and passes its signals to the ui component, like `HealthPage`. **Provide the store on the route** (`providers: [XStore]` in the feature's routes), never in the component's own `providers`: a component's own providers win over the fake a story or test supplies. The store then outlives the page, so a page that shows a User's data loads it anew in its constructor and never shows an earlier visit's, like `OverviewPage`: give the resource new parameters, because `reload()` keeps the old value and does nothing while a request is running. Use `reload()` only for the current state of the page that is open, such as after saving in a dialog or after a conflict, like `TransactionPageStore`: the page stays, and its button keeps the focus. `withDetailsPage` does all of this for a page with the details of one thing that can be deleted there. The exception to providing it on the route is `AuthenticationStore`: the app provides it, because the session matters on every route.
6. **Route.** Add a lazy `loadChildren` entry in `apps/web/src/app/app.routes.ts`, among the children of the route that spreads `requireSignIn` and before `**`. A page outside it is visible without signing in. Authentication's routes load their page lazily themselves, because the app imports that library for the session bar anyway.
7. **Stories.** Next to each component, `<component>.stories.ts` (see below).
8. **Texts.** In English and German, see [Translations](#translations).
9. **Checks.** Lint, format check, translation check, type check, unit tests, story tests and build all pass (commands in `README.md`).

## Translations

Every text a User reads comes from translation files, in English and German; `libs/authentication/*` is the reference. Use the German terms from [`GLOSSARY.md`](../GLOSSARY.md) and address the User as "du".

To add a domain's translations:

1. Create `en.json` and `de.json` in `libs/<name>/ui/src/lib/translations/`: one flat object each, with keys like `signIn` or `error.unreachable` and placeholders like `{{ email }}`.
2. Next to them, add `<name>.translations.ts` like `authentication.translations.ts`, and export it from the ui library's `index.ts`.
3. Load them in the domain's routes, on the route that has its pages as `children` or on the page's own route: `resolve: { translations: loadTranslations(<name>Translations) }`. They are then there before the page is, which keeps the server-rendered page unchanged in the browser. Only shared and authentication's translations are loaded by the app itself, because the session bar is on every page.
4. In a ui or feature component, `protected readonly t = injectTranslate(<name>Translations)`, then `{{ t('signedInAs', { email: email() }) }}` in the template. A key that doesn't exist fails the build.

Rules:

- The texts of the app's own pages, such as the one for unknown addresses, are in `apps/web/src/app/translations/`.
- A text that several domains use goes into `libs/shared/ui` (`sharedTranslations`). Lint rejects another domain's translations and `@jsverse/transloco` itself.
- Stores and the inputs of ui components hold what happened, such as `{ reason: 'unreachable' }`, never a finished sentence. The ui component picks the text.
- Pass what a User entered as a value for a placeholder. It is shown as it is.
- `npm run translations:check` names every text that is missing in a language. CI runs it.
- Tests and stories run in English: add `provideTranslations(() => 'en', <name>Translations)` to their providers (in stories through `applicationConfig` in the meta). Unit tests then wait for `TestBed.inject(ApplicationInitStatus).donePromise` before they render.

### Messages for invalid input

The API rejects invalid input with codes and the values for their messages ([ADR 0014](../docs/adr/0014-api-errors.md)); `AccountsStore` and `AccountForm` are the reference.

- The store turns a failed request into errors with `readInputErrors(error)` from `@kontorfish/shared/data-access`. It returns `null` if the request failed for another reason than its input.
- The ui component gets the message from `injectInputErrorMessage(<name>Translations)`: the text `inputError.<code>` of its domain, in which the placeholders are the API's values. Lists are joined with commas. Format amounts with `formatMoney` before passing them on.
- For a code without a text, and for a malformed request, which has no code, it returns a general message.

## Dialogs

Every dialog is a component that a function opens with the CDK's `Dialog`, which traps the focus, closes on Escape and a click outside, and returns the focus to the button.

- **Before deleting something or saving it anyway,** use `injectConfirm()` from `@kontorfish/shared/ui`. It resolves to whether the User confirmed.
- **For a form,** see [Forms in dialogs](#forms-in-dialogs).
- **For any other question,** write a component with a `kf-dialog-layout`, which has the look, the name and the description, and next to it a function that opens it with `injectOpenDialog()`. `ApplyToDialog` in `libs/recurring-transactions/ui` is the reference. Put the harmless choice first, because it gets the focus. Closing without an answer resolves to `undefined` and must change nothing.
- **One on top of another** opens only if the component that asks is inside the dialog on top, such as a form that asks before it saves. Otherwise the function does nothing, so a button pressed twice opens one dialog. Never write the IDs for a dialog's name and description yourself; `injectDialogIds()` returns those of the dialog that a component is in.
- **If the question follows from state,** such as a warning after saving, open it with `askWhile`, like `TransactionForm`. It closes the dialog if its reason goes away.
- **A button whose request is running** has `aria-disabled` instead of `disabled`, and its handler ignores further clicks. A disabled button loses the focus, and a dialog couldn't return it.
- **In stories,** find a dialog with `screen`, because it is outside the `canvas`. `#storybook/dialogs` has functions to open one, to press Escape or click outside, and to wait until all are closed.

### Forms in dialogs

Editing what a page shows belongs in a dialog on that page, so that the User stays there and sees the new state. A form for something new has a page of its own, with an address, and so does what has no page with details yet. Both use the same form component from the ui library. `EditTransactionDialog` in `libs/transactions/feature` is the reference:

- **The dialog** is a feature component around a `kf-form-dialog` (`libs/shared/ui`), which has the heading, says that the form loads or couldn't be loaded, and closes on Escape and a click outside, but not while `saving`. The form is its content, only once the `status` is `loaded`.
- **Its constructor** loads what the form offers and clears the errors of an earlier one. What is edited comes from the page as the dialog's data and doesn't change while the dialog is open. Otherwise, saving again could send the version of a change that the User hasn't seen ([ADR 0016](../docs/adr/0016-first-change-wins.md)).
- **The form component** gets no `returnTo` in a dialog. It then has no heading, and a button that emits `cancelled` instead of the link; the dialog passes that on to `cancel()` of the `kf-form-dialog`.
- **It asks before it drops changes.** `kf-form-dialog` does that itself for Escape, a click outside, `cancel()` and links in the form, and closes at once if every field has its starting value. For that, bind the starting values as attributes (`[attr.value]`, `[attr.checked]`, `[attr.selected]`, and `[textContent]` of a `textarea`), never as properties. A field whose text doesn't tell every change registers a check with `alsoCount()`, like `PayeeField`. The browser's Back button doesn't ask.
- **After saving,** the dialog closes itself. It stays open if that failed, with what was entered.
- **The page** opens it with `injectOpenFormDialog()` when the ui component emits `edit`. The dialog can inject the stores of the page's route. Saving loads the page's current state (`loadIfShown`). If the last attempt failed, the page calls `reload()` once the dialog is closed, because the state may be another one by then. The old state stays until the new one is there, so that the button gets the focus back.
- **In stories,** open it from the page, like `edit-transaction-dialog.stories.ts`.

## Adding a Preference

`language` and `numberFormat` are the reference; a new Preference goes through the same places.

1. **API:** an enum like `NumberFormatPreference` in `backend/Kontorfish.Api/Common/Preferences/` with `Automatic` first, a property on `UserPreferences`, its `HasConversion` and `HasDefaultValue` in `KontorfishDbContext` (existing rows get the default), a migration, and the field in the request (with `JsonRequired`), the response and both handlers. Extend `PreferencesTests`, then run `npm run contract:generate`. A Preference with more values than an enum can hold is a string that the handler checks, like `timeZone`.
2. **What applies:** in `libs/shared/data-access`, add it to `Preferences` and `defaultPreferences`, and add two tokens like `AUTOMATIC_LANGUAGE` (what "Automatic" results in, handed from the server to the browser) and `LANGUAGE` (the User's choice, otherwise the automatic one, with `injectAppliedPreference`). Pages use only the second; neither may be derived from another Preference. What changes how amounts look also goes into `MONEY_FORMAT`, which pages use for them, and into `MoneyFormat` and `formatMoney` in `libs/shared/ui`. `loadPreferences` resolves `MONEY_FORMAT` and `DATE_FORMAT` on every page, so that the server always hands the results over; do the same there for a token that isn't part of them. What only the device knows, like `AUTOMATIC_TIME_ZONE`, reaches the server through a cookie (`DeviceTimeZone`) and can change while the page is open, so such tokens hold a signal.
3. **Page:** in `libs/preferences`, add it to `AutomaticPreferencesView`, the form with its translations and examples, and to `automatic` in `PreferencesPage`.
4. **Tests:** the stories of the form, `load-preferences.spec.ts`, and the reset after each test in `e2e/tests/preferences.spec.ts`, which has to send every Preference. Other e2e tests never save Preferences, because they run at the same time with the same User.

**Without "Automatic":** a Preference has an automatic value unless an ADR says otherwise. The first day of the week has none and is Monday by default ([ADR 0024](../docs/adr/0024-first-day-of-the-week.md)). For such a Preference, the steps differ like this:

- **API:** the enum has no `Automatic`. Its default comes first, so that it is the zero value and existing rows get it: seven days with Monday first, unlike .NET's `DayOfWeek`, which starts with Sunday.
- **What applies:** there is only one token, `FIRST_DAY_OF_WEEK`, which reads the User's choice directly. Signed-out visitors get the default from `defaultPreferences`. The server hands the value over with the Preferences, so it needs no state key of its own. `loadPreferences` still resolves the token on every page, so that the value stays the same until the page is loaded anew.
- **Page:** the form offers only the actual values, without an "Automatic" option, and shows the default until the User chooses another one. There is no automatic result to show, so nothing goes into `AutomaticPreferencesView` or `automatic`. In `PreferencesForm`, it isn't in `SelectedPreferences` but directly in `PreferencesView`, and its entry in `fields` lists the options itself instead of using `field()`.
- **Tests:** the stories also assert that there is no "Automatic" option, and the reset in the e2e tests sends the default.

## Stories

One Storybook for the workspace lives in `storybook/` and picks up every `libs/**/*.stories.ts`. Stories use CSF Next: `import preview from '#storybook/preview'`, then `preview.meta({...})` and `meta.story({...})`. Every story with a `play` function is a Vitest interaction test (`npm run test:storybook`, headless Chromium), so give each story a `play` that asserts what the user sees. Export each one as a literal `meta.story({...})`: one that a helper function returns is skipped without a warning.

- **ui component:** one story per state, driven by `args` (`health-status.stories.ts`). Outputs become `fn()` spies in `args`, so a `play` can assert them.
- **Feature component with a fake store** (the default): provide a fake through `moduleMetadata({ providers: [{ provide: XStore, useValue: fake }] })`. The fake has the store's signals and `fn()` methods (`health-page.stories.ts`, `Healthy`, `Unhealthy`, `CheckAgain`).
- **Feature component against mocked HTTP:** when the store's own mapping of responses is what the story is about, use the real store with `applicationConfig({ providers: [provideApi()] })` and `moduleMetadata({ providers: [XStore] })`, and mock the request in `beforeEach: ({ msw }) => msw.use(...)` with the generated handlers from `@kontorfish/<name>/api-client/mocks` (`UnhealthyFromApi`). Requests without a handler pass through.

Stories may import their own domain's `@kontorfish/<name>/api-client/mocks`, `#storybook/preview` and `#storybook/dialogs` despite the layer rules; lint allows that only in `*.stories.ts` and still rejects the main `@kontorfish/<name>/api-client` entry there. Vitest strips types without checking them, so run `npm run typecheck` after editing stories or specs; it type-checks the stories and every project's specs. A new library with specs needs a `typecheck` target like the others in its `project.json`.

If story tests fail with "needs to be compiled using the JIT compiler" or Vite reports "optimized dependencies changed", a newly imported package was not pre-bundled: add it to `optimizeDeps.include` in `storybook/.storybook/main.ts`, and delete `node_modules/.cache/storybook` once.

Storybook and the story tests need neither the .NET SDK nor Docker. The story tests need Playwright's Chromium once per machine: `npx playwright install chromium`.
