# Backend

.NET 11 API in vertical slices (ADR 0005), orchestrated with Aspire for development and integration tests (ADR 0006). How to add a slice: [CLAUDE.md](CLAUDE.md).

| Project | Contents |
|---|---|
| `Kontorfish.Api` | The API. Slices live in `Features/<Feature>/<UseCase>/`; intentionally shared code in `Common/`. |
| `Kontorfish.Worker` | The background worker, a process of its own that uses the API's data model and `Common/`. See [The worker](#the-worker). |
| `Kontorfish.Api.Tests` | Unit tests of the API and the worker, which run the API in memory without Docker or a database (`Testing/`), and the architecture tests (`Architecture/`) that enforce the slice rules. Queries and handlers that read the database are tested on EF Core's in-memory database: `InMemoryDatabase.Create()` gives each test an empty `KontorfishDbContext` of its own (see `AccountAccessTests`). That shows which rows a query returns, such as what a User can and can't reach; whether its SQL runs on PostgreSQL, and the constraints, stay with the integration tests. |
| `Kontorfish.Api.IntegrationTests` | Tests that boot the AppHost and call the API over HTTP. They run one at a time and share one running app (`SharedApp`), whose database is emptied before each test; what no endpoint shows or does yet goes through `Database.cs`, the API's own `KontorfishDbContext` on that database. Only tests that stop a resource or depend on the startup boot their own. |
| `Kontorfish.AppHost` | Aspire AppHost: Postgres, the migration step, the API, the worker and the web SSR dev server. |
| `Kontorfish.ServiceDefaults` | OpenTelemetry and health check defaults. |

The SDK is pinned in `global.json`, package versions live in `Directory.Packages.props` (resolved versions in each project's committed `packages.lock.json`; CI restores in locked mode, so run `dotnet restore` and commit the lock files after changing packages), and `Directory.Build.props` turns on nullable, warnings as errors, the recommended analyzers and code-style checks for every project.

## Prerequisites

- The .NET SDK version from `global.json`.
- Docker, for Postgres (running the app and the integration tests).
- Node 24, to run the web app (see [`web/README.md`](../web/README.md)). The integration tests don't need Node.
- Once per clone, from `backend/`: `dotnet tool restore` (installs `dotnet-ef`, which builds the migration bundle).
- Once per machine: `dotnet dev-certs https --trust`, otherwise the AppHost asks to trust its certificate on start.

## Commands

Run from `backend/`.

| What | Command |
|---|---|
| Run everything (Postgres, migrations, API, worker, web, dashboard) | `dotnet run --project Kontorfish.AppHost` (or `aspire run`) |
| Run without the web app | `dotnet run --project Kontorfish.AppHost -- --Kontorfish:IncludeWeb=false` |
| Build (warnings fail the build; also writes the OpenAPI document) | `dotnet build Kontorfish.slnx` |
| Format check | `dotnet format Kontorfish.slnx --verify-no-changes` |
| Fix formatting | `dotnet format Kontorfish.slnx` |
| All tests (needs Docker) | `dotnet test --solution Kontorfish.slnx` |
| Unit and architecture tests (no Docker) | `dotnet test --project Kontorfish.Api.Tests` |
| Architecture tests only | `dotnet test --project Kontorfish.Api.Tests -- --filter-namespace "Kontorfish.Api.Tests.Architecture"` |
| Integration tests only (needs Docker) | `dotnet test --project Kontorfish.Api.IntegrationTests` |
| Tests with coverage | See [Code coverage](#code-coverage) |
| Add a migration | `dotnet ef migrations add <Name> -p Kontorfish.Api -s Kontorfish.Api -o Common/Database/Migrations` |
| Build the migration bundle | `dotnet ef migrations bundle -p Kontorfish.Api -s Kontorfish.Api -o <path>/efbundle --force` |

## Test results and code coverage

CI shows the results of both test suites and the line coverage in the job summary and, on PRs, in a comment. The HTML coverage report is in the run's `test-report-backend` artifact. Only the unit tests (`Kontorfish.Api.Tests`) count for coverage. The backend job fails if it is below `min-coverage` in `.github/workflows/_backend.yml`, the only place the minimum is set.

`Kontorfish.Api.Tests` references `Microsoft.Testing.Extensions.CodeCoverage`. `coverage.config.xml` decides what is measured: only `Kontorfish.Api`, `Kontorfish.Worker` and `Kontorfish.ServiceDefaults`, not the tests or the AppHost. Generated code is left out: source generator output under `obj/` (the OpenAPI XML comment support) and the EF Core migrations and model snapshot in `Common/Database/Migrations/`. To leave out code that only wires up the framework, mark it `[ExcludeFromCodeCoverage]`. Queries are not left out: unit-test them on the in-memory database (see the table above).

To measure it the way CI does, from `backend/` (after a build; the settings path must be absolute):

```sh
dotnet test --project Kontorfish.Api.Tests --no-build -- --coverage --coverage-settings "$PWD/coverage.config.xml" \
  --coverage-output-format cobertura --coverage-output coverage.cobertura.xml --results-directory "$PWD/TestResults"
```

`TestResults/` is ignored by git.

## The web resource

The AppHost installs the npm packages in `web/` (the `web-installer` resource) and then runs `npm start` there as the `web` resource: the Angular dev server with SSR, on a port Aspire passes in `PORT`, with the API's address in `API_BASE_URL`. Open it on http://localhost:4200; if that port is taken when the AppHost starts, Aspire picks a random one, shown in the dashboard. It starts after the API is healthy. The configuration switch `Kontorfish:IncludeWeb=false` leaves it out; the integration tests set it so they never start Node (ADR 0006).

## Forwarding to the web app

In the container image the API is the only entry point (ADR 0004): `Common/Web/SsrForwarding.cs` forwards every path outside `/api` to the SSR server with YARP, keeping the browser's `Host` header. It is on only when `Kontorfish:SsrUrl` is set (env `Kontorfish__SsrUrl`; the image sets `http://127.0.0.1:4000`). Unknown `/api/*` paths return 404, or 401 without a session (`MapApiNotFound` in `Common/Endpoints/EndpointDiscovery.cs`) and are never forwarded. Under Aspire the setting is unset, and the browser uses the `web` resource directly.

Behind a reverse proxy that handles HTTPS, `Common/Web/ForwardedProtocol.cs` takes the request's scheme from `X-Forwarded-Proto` if the sender is trusted ([ADR 0011](../docs/adr/0011-trusted-proxies.md)), before any other middleware except the `AllowedHosts` check. YARP then sets `X-Forwarded-Proto` for SSR from that scheme, replacing what the client sent. The image makes SSR trust that one header (`NG_TRUST_PROXY_HEADERS`), so it renders for the `https` origin and the browser reuses the data in the page.

## Database and migrations

- The connection string is the standard ASP.NET Core one named `kontorfish`: `ConnectionStrings:kontorfish` in configuration, or the environment variable `ConnectionStrings__kontorfish`. Aspire injects it in development.
- Migrations are applied by a separate step, never by the API at startup (ADR 0004). The step is an EF Core migration bundle. It holds a PostgreSQL advisory lock while it migrates, so two runs at the same time wait for each other.
- In Aspire, `migrations-bundle` builds the bundle and `migrations` runs it. The API and the worker start only after `migrations` exits with code 0.

## OpenAPI contract

Every build of `Kontorfish.Api` writes its OpenAPI document to `web/openapi/kontorfish.json` (ADR 0007), where Orval generates one web client per tag from it (ADR 0008). The document is committed. After changing an endpoint or its types, run `npm run contract:generate` in `web/` and commit the document and the client together; `npm run contract:check` fails if either is stale. See [`web/README.md`](../web/README.md#api-contract).

## Version

The version comes only from the git tag (ADR 0009). [MinVer](https://github.com/adamralph/minver), referenced from `Directory.Build.props`, reads the latest `v*` tag (tag prefix `v`) when the projects build:

- On a commit tagged `v0.1.0`, the version is `0.1.0`.
- On a later untagged commit, it's a pre-release of the next patch, such as `0.1.1-alpha.0.3` (3 commits after the tag). Before the first tag, it's `0.0.0-alpha.0.<height>`.
- The informational version, which `/api/health` reports, adds the commit SHA: `0.1.0+<sha>`.

Nothing writes a version into files by hand; `web/package.json` stays `0.0.0`. `build/artifacts.sh` computes the version once, writes it to `artifacts/version` and builds everything with it, so the image gets the same version. To build with a given version, set `MinVerVersionOverride` (environment variable or `-p:`); the release workflow does this with the version from the tag.

Without a git directory (for example a source archive), MinVer warns with MINVER1001 and the build succeeds as `0.0.0-alpha.0`; that warning is exempt from warnings as errors in `Directory.Build.props`.

**CI checkouts need the full history and tags** (`actions/checkout` with `fetch-depth: 0`). A shallow clone has no tag to read: it still builds, but as `0.0.0-alpha.0`. The shared setup step (`.github/actions/setup-dotnet`) fails on a shallow clone, so a wrong checkout shows up in CI. The image end-to-end tests check that `/api/health` reports the version from `artifacts/version` (in a release, the tag's version).

## Authentication

**Every endpoint answers 401 without a session by default** (a fallback authorization policy). An endpoint opts out with `.AllowAnonymous()`, and `OpenEndpointsTests` fails unless it is also on the list there. Open today are `/api/health`, `/api/users/exists`, `/api/login`, `/api/register`, the forwarding to the web app and, in development only, `/health` and `/alive`. Identity's `refresh`, `confirmEmail`, `resendConfirmationEmail`, `forgotPassword` and `resetPassword` would work without a session but are closed, because Kontorfish sends no email and doesn't use token sign-in yet.

`Common/Authentication/` sets up ASP.NET Core Identity ([ADR 0010](../docs/adr/0010-authentication.md)) and maps its ready-made endpoints under `/api`, such as `/api/register`, `/api/login` and `/api/manage/info`. They aren't slices; what Identity lacks is in `Features/Authentication/`.

- `FirstSignUpFilter` wraps `/api/register`: it makes the first User Admin, gives them their Workspace and rejects every later sign-up with 403. The `FirstSignUps` table records that it happened, so sign-up stays closed even after every User is deleted. A transaction with an advisory lock (keys in `Common/Database/AdvisoryLocks.cs`) makes simultaneous sign-ups wait for each other.
- `/api/login` returns tokens unless it is called with `?useCookies=true`, which sets the 30-day session cookie. The web app always does that.
- `SessionKeys` keeps the Data Protection keys that encrypt this cookie in the `DataProtectionKeys` table, so sessions survive a new container and every container on the database accepts them. `FirstSessionKey` takes an advisory lock at startup, so containers that start together on a new database create one key, not one each.
- Five failed sign-ins lock a User for five minutes. `AtomicLockoutUserManager` counts each failure in one SQL statement, so simultaneous attempts all count, also on several containers, and one that finishes after the lock is rejected even with the right password. `DiscreetSignInManager` makes a locked User, an unknown email address and a wrong password indistinguishable: the same 401, after hashing a password once.
- `POST /api/sign-out` deletes the session cookie of this browser and needs a session. It only accepts a JSON body (`{}`), so a page on another site can't call it.

## Workspaces

Every User is a member of a Workspace. `FirstSignUpFilter` creates it in the same transaction as the User, and the `Workspaces` migration did it for existing Users. It has no stored name ([ADR 0013](../docs/adr/0013-languages-and-preferences.md)), and no page shows or changes it yet. A Workspace can have several members, but no endpoint adds one.

`Common/Workspaces/WorkspaceMembership.cs` is the only place that decides who can reach a Workspace; being an Admin makes no difference. Everything that belongs to a Workspace must go through it: `db.WorkspacesOf(userId)` filters a query (`db.AccountsOf(userId)` in `Common/Accounts/AccountAccess.cs` is built on it), and `db.FindWorkspaceAsync(userId, workspaceId, ct)` picks the one a request is about. Answer 404 if it fails, before validating the input, so that nobody learns what exists. Only a body that ASP.NET Core can't read gets its 400 first, whether or not the Workspace or Account exists. `user.GetUserId()` (`Common/Authentication/CurrentUser.cs`) gives the signed-in User's ID.

Endpoints that list or create something take the Workspace as the optional query parameter `workspaceId`. Without it, they use the User's only Workspace, so the web app doesn't need to know about Workspaces. A User in several has to name one; otherwise the answer is 404 too.

## Accounts

`Common/Accounts/` holds what the slices in `Features/Accounts/` share: the `Account` and `Transaction` entities, the Account types, the Accounts a User can reach (`AccountAccess`), the rules for its name (`AccountName`) and the supported currencies (`Currencies`, only EUR so far). `GET /api/accounts` lists the Accounts of a Workspace with their balances, sorted by name, and `POST /api/accounts` creates one. `GET /api/accounts/{accountId}` reads one, and `PUT` on the same path changes its name and type, the only things that can change. `PUT` needs the `version` that `GET` returned and answers 409 if the Account has changed since ([ADR 0016](../docs/adr/0016-first-change-wins.md)); its transactions don't count as a change. Both answer 404 if the User can't reach the Account's Workspace. No two Accounts in a Workspace have the same name, ignoring case and surrounding spaces ([ADR 0018](../docs/adr/0018-payees-exist-through-transactions.md)): both answer with the code `name.taken`, also if an overlapping request takes the name first. A unique index makes sure of it. EF Core can't declare it, because it is on an expression, so it is only in the migration `UniqueAccountNames`; `SameName` in `Common/Database/` uses the same expression in queries. Invalid input is answered with 400 and a list of errors with codes; [CLAUDE.md](CLAUDE.md#reporting-invalid-input) explains how.

A balance is the sum of the Account's `Transaction`s up to and including today, and the projected balance the sum of all of them; both are calculated when read and never stored ([ADR 0012](../docs/adr/0012-balances-from-transactions.md)). `WithBalances` in `Common/Accounts/Balances.cs` is the only place that calculates them; every query that needs a balance selects from it. The projected balance is `null` if no transaction is upcoming. Endpoints that answer with balances take the IANA name of the User's time zone in the query parameter `timeZone` and work out from their own clock which day is today there (`TimeZoneName.FindOrUtc`). Without it, or if it is unknown, they use UTC, so that a page never fails because of it; saving rejects such a name instead. Amounts are integers in the currency's minor unit ([ADR 0003](../docs/adr/0003-money-and-currencies.md)). `POST` takes an optional `startingBalance` with an `amount` and the IANA name of the User's `timeZone`, the one they have chosen in their Preferences or their device's; the API works out from its own clock which day it is there. Unless the amount is 0, it is saved with the Account as a transaction of type `Opening`, of which the database allows one per Account. Every transaction has the `Date` it counts for and, separately, when (`CreatedAt`, UTC) and the `TimeZone` that decided its day.

## Transactions

`GET /api/accounts/{accountId}/transactions` answers with the Account, its balances and its transactions, all read in one SQL statement so that they match. `upcoming` has those after today, the nearest first, and `transactions` the others, the newest first. Within a day, the one entered last comes first in both. `POST` on the same path records an expense or income: an `amount`, which is negative for an expense, a `date`, a `title`, an optional payee as `payeeId` or `payeeName`, an optional `description`, and the `timeZone` that decides which day is today. A listed transaction has the `recurringTransactionId` of the recurring transaction that created it, or `null`. The date can be up to 10 years after today. Both answer 404 if the User can't reach the Account's Workspace.

The rules for the input are in `Common/Accounts/TransactionInput.cs` and apply to every request that implements `ITransactionInput`. Such transactions have the type `Ordinary`; unless it is part of a transfer, whether one is an expense or income is only in the sign of its amount.

`GET /api/transactions/{transactionId}` reads one with its `type`, its Account and the ID and title of its recurring transaction, if any, `PUT` on the same path replaces everything a User can change, and `DELETE` removes it for good. Editing keeps the moment of entry and the time zone it was recorded with. `GET` also returns a `version`, which `PUT` needs in its body and `DELETE` in the query parameter `version`. If the transaction has changed since, both answer 409 and change nothing, before the input is checked ([ADR 0016](../docs/adr/0016-first-change-wins.md)). `db.TransactionsOf(userId)` in `AccountAccess` finds the transactions that a User can reach, and with a `type` only those of that type. `GET` also returns an opening transaction, whose `type` is `opening` and whose `title` is `null`. `PUT` and `DELETE` ask for `Ordinary` ones and answer 404 for an opening one, which has endpoints of its own, described below.

A payee is a record in a Workspace that transactions and recurring transactions point to ([ADR 0018](../docs/adr/0018-payees-exist-through-transactions.md), [ADR 0019](../docs/adr/0019-recurring-transactions-can-make-transfers.md)), and that the API returns with its `id` and `name`. A request for a transaction or recurring transaction names an existing one in `payeeId` or, by its name, one that may be new in `payeeName` ([ADR 0021](../docs/adr/0021-the-api-refers-to-payees-by-id.md)). More than one of these and `otherAccountId` is rejected with the codes `payee.idAndName` and `payee.withOtherAccount`. An ID that doesn't exist or is in another Workspace is rejected with the code `payee.unknown`, once everything else in the input is valid. `PayeeInput.cs` holds these rules. `GET /api/payees` lists a Workspace's payees, the one whose latest transaction was entered last first, whatever that transaction's date, and those that only recurring transactions name at the end; it answers 404 if the User can't reach the Workspace. `GET /api/payees/with-mentions` in `Features/Payees/` is for managing payees ([ADR 0020](../docs/adr/0020-renaming-and-merging-payees.md)): it lists them with their IDs, their versions and how many transactions and recurring transactions name each, in no particular order, and answers 404 in the same way. It also compares them: `totals` and `countedTransactions` are the sums and the number of the transactions in a period, with the same parameters and rules as in the overview below. The numbers of what names each payee cover everything whatever the period, because a merge moves it all. `unknownPayee` has the same `totals` and `countedTransactions` for the unknown payee, apart from the payees and without an ID, a name or a version, or is `null` if nothing lacks a payee, whatever the period. `GET /api/payees/{payeeId}` reads one with its `version`, and `PUT` on the same path renames it. `PUT` needs that version and answers 409 if the payee has been renamed since; what names it doesn't count as a change. The name of an Account is fine, but that of another payee is rejected with the code `name.takenByPayee`, whose values are the `id` and `name` of the payee that has it. Both answer 404 if the User can't reach the payee (`db.PayeesOf(userId)` in `AccountAccess`). `GET /api/payees/{payeeId}/overview` is for the payee's own page: it answers with its name and its `totals`, one entry for each currency with the sums of the `expenses` and the `income`, both without a sign. They count the transactions up to today in the `timeZone` of the request, in all Accounts of the Workspace, and are calculated when they are read. The list is empty if none counts, and the answer is 404 as above. The optional days `from` and `to`, both included, limit them and `transactions` to a period ([ADR 0023](../docs/adr/0023-periods.md)), but neither `upcoming` nor `recurringTransactions`; a `to` before `from` is rejected with the code `period.endBeforeStart`. `Common/Accounts/Period.cs` holds these rules. `recurringTransactions` has all that name the payee, including ended ones, in the order of `GET /api/recurring-transactions`; they don't count towards the totals. `upcoming` and `transactions` have the payee's transactions in all Accounts of the Workspace, in two sections like an Account's, each with the Account it is in. `moreUpcoming` and `moreTransactions` say where the next part of each starts, or are `null`; `GET /api/payees/{payeeId}/transactions/more` loads it from there, given the same `from` and `to`. `GET /api/payees/unknown/overview` and `GET /api/payees/unknown/transactions/more` answer in the same way for the unknown payee ([ADR 0022](../docs/adr/0022-the-unknown-payee-is-only-read.md)) of a Workspace, chosen as in the list, but without an ID and a name. `exists` says whether anything lacks a payee, whatever the period. What counts as such is decided only in `Common/Accounts/UnknownPayee.cs`. `POST /api/payees/{payeeId}/merge` moves everything that names the payee to the one in `keptPayeeId`, which keeps its name, and deletes the payee. It needs the versions of both in `version` and `keptVersion`, answers 404 and 409 for either as above, and rejects the payee itself and one in another of the User's Workspaces with the codes `keptPayee.same` and `keptPayee.otherWorkspace`. `Common/Accounts/Payees.cs` is the only place that finds, creates and deletes payees:

- `ResolvePayeeAsync` finds the payee that a request names. It looks for an ID only once it holds the lock on the payees, so that the payee can't disappear before what names it is saved. A name goes to `FindOrCreatePayeeAsync`.
- `FindOrCreatePayeeAsync` looks for the name in the Workspace of the Account, ignoring case and surrounding spaces, and creates a payee if there is none. An existing one keeps its spelling, even if only what is edited uses it. A name never becomes an Account.
- Whatever can remove the last mention of a payee calls `DeleteUnusedPayeesAsync` in the same database transaction: editing or deleting a transaction, turning it into a transfer, changing a recurring transaction's payee or replacing it with an Account, and deleting a recurring transaction. A mention by a recurring transaction counts like one by a transaction, also before its first due day and after it has ended.
- Whoever adds or removes a mention holds the lock on the Workspace's payees (`LockPayeesAsync`, a lock on its row in `Workspaces`) until the database transaction ends. Only creating what is due needs no lock: the recurring transaction's own mention keeps the payee, and its row is locked. So requests that name the same new payee share it, and none loses its payee because another one deletes it. Take this lock last: recurring transaction, then transactions, then payees. Otherwise, two requests can block each other.
- Whoever changes everything that names a payee, as merging does, begins with `BeginWithLockedMentionsAsync` in `Common/Accounts/PayeeMentions.cs`. It locks the mentions and then the payees. A mention can be added in between, and waiting for its lock afterwards could block whoever holds it and needs the payees next. So it only tries to lock such mentions and, if one is in use, releases everything and starts again.
- A merge gives everything it moves a new version (`MoveMentionsAsync`), so a form opened before is rejected and can't undo the merge. It leaves alone what named the kept payee before, and the kept payee's version stays the same.
- A rename changes only the payee and its version, and takes only the lock on the payees ([ADR 0021](../docs/adr/0021-the-api-refers-to-payees-by-id.md)). A form opened before can be saved: it refers to the payee by its ID, so its transaction has the new name. A rename and the worker don't wait for each other.
- A unique index in the migration `Payees` makes sure that a name exists only once in a Workspace, compared by `SameName` like the names of Accounts. `PayeeWorkspaceId` of a transaction or recurring transaction is in the foreign keys to both the payee and the Account, so both are in the same Workspace. The check constraint of transfers keeps payees out of them.

A transfer is two such transactions in different Accounts, its sides ([ADR 0017](../docs/adr/0017-transfers-are-linked-transactions.md)). Each has the other's ID in `OtherSideId`; `Common/Accounts/Transfers.cs` holds what both sides share.

- `POST` creates both together if the request has an `otherAccountId` instead of a payee: the other side gets the opposite amount and the same date, title and description. The rules for that Account are in `OtherAccountInput.cs`. One that the User can't reach is as unknown as one that doesn't exist.
- Lists and `GET` name the other side's Account in `otherAccount`, which is `null` for expenses and income.
- When a transfer is created, or an expense or income becomes one, `date.beforeStart` checks both Accounts, with one error for each that is affected. For a transfer, or one that an edit ends, `account` in its values is that Account's name.
- `GET` for a single transaction also returns the `id`, `date` and `title` of the other side in `otherSide`, and its version as `otherVersion`. Both are `null` for expenses and income. `DELETE` needs both versions, in the query parameters `version` and `otherVersion`, and deletes both sides. If either has changed since, or `otherVersion` is missing, it answers 409.
- `PUT` needs `otherVersion`, too, and the other side's Account as `otherAccountId`. The amount changes both sides, and the opposite sign reverses them. The date, title and description belong to the side that is edited.
  - A different `accountId` or `otherAccountId` moves that side; the rules for the Accounts are the same as when creating a transfer. `date.beforeStart` checks the edited side if its date or Account changes, and the other side, with its own date, if its Account changes.
  - Without an `otherAccountId`, the other side is deleted and an ordinary expense or income remains, with the payee, if any. That needs `acceptOtherSideDeletion`; otherwise, the answer is the code `transfer.deletesOtherSide` with the name of the other side's `account`, together with any `date.beforeStart`.
- `PUT` with an `otherAccountId` for an expense or income turns it into a transfer, with the same rules as `POST`: the other side is added with the opposite amount and the date, title and description that are saved. The transaction keeps the link to the recurring transaction that created it, and the other side has none.
- What changes both sides locks them with `LockSidesAsync` first, always in the same order, so that requests from opposite sides can't block each other. `LockCreatedAndOtherSidesAsync` locks in that order, too, for a recurring transaction that changes all it has created. Before a created transaction gets another side, `WaitForRecurringTransactionAsync` makes sure that no such change is running, because that one wouldn't know the new side.
- The database makes sure that each side is linked to exactly one other: a deferred foreign key on `OtherSideId` and `Id` requires that the other one links back, so saving or deleting only one side fails when it is committed. EF Core can't declare it, so it is only in the migration `Transfers`. A check constraint keeps payees and opening transactions out of transfers.

`/api/accounts/{accountId}/starting-balance` is the Account's opening transaction: `GET` reads it with its Account, `PUT` corrects its `amount` and `date` (keeping the moment of entry and the time zone), `DELETE` removes it, and `POST` adds one to an Account that has none. The amount can be negative but not 0, and the date can't be after today in the request's `timeZone` (`Common/Accounts/StartingBalanceInput.cs`). The first three answer 404 if the Account has none. `GET` also returns a `version`, the same as `GET /api/transactions/{transactionId}` for this transaction, which `PUT` and `DELETE` need and check as for other transactions. A unique index allows one per Account, so of two `POST`s at the same time the second gets 400 with the code `startingBalance.exists`. The list of transactions says in `hasStartingBalance` whether there is one.

## Recurring transactions

A recurring transaction is a rule, not a transaction, and never counts towards a balance ([ADR 0015](../docs/adr/0015-recurring-transactions.md)). It creates expenses and income or, with another Account instead of a payee, transfers ([ADR 0019](../docs/adr/0019-recurring-transactions-can-make-transfers.md)). `Common/RecurringTransactions/` holds the entity, the rules for the interval and what creates the transactions.

`POST /api/accounts/{accountId}/recurring-transactions` sets one up: an `amount`, `title`, `payeeId` or `payeeName` and `description` with the rules for transactions, optionally an `otherAccountId` instead of the payee with the rules in `OtherAccountInput.cs`, an interval of `intervalCount` (1 to 100) `intervalUnit` (`weeks`, `months` or `years`), a `firstDate` from today up to 10 years after today, an optional inclusive `endDate`, and the `timeZone` that decides which day is today. That time zone is stored and never changes. So is the day of the month of the first date (`OriginalDay`), because the next date is earlier in a month that doesn't have it.

`GET /api/recurring-transactions` lists those of a Workspace: the active ones first, the nearest next date at the top, then the ended ones (`isEnded`), whose next date would be after their end date. Both answer 404 if the User can't reach the Workspace. The list and reading a single one name the other Account in `otherAccount`, which is `null` without one.

`GET /api/recurring-transactions/{recurringTransactionId}` reads one, and `PUT` on the same path replaces everything but its time zone; `db.RecurringTransactionsOf(userId)` in `RecurringTransactionAccess.cs` finds those a User can reach. `GET` also returns a `version`, which `PUT` needs in its body and `DELETE` in the query parameter `version`. If the recurring transaction has changed since, both answer 409 and change nothing ([ADR 0016](../docs/adr/0016-first-change-wins.md)). That includes the worker: once it has moved the next date on, a form opened before is outdated. `PUT` runs under the lock described below:

- It compares the version before everything else, because the next step changes the row itself.
- It then creates what was due before the edit, with the old values. If `nextDate` is the one from before that step, the User hasn't changed it, and the rule goes on from it with the interval sent.
- A changed `nextDate` has to be from today up to 10 years after today and after `LastHandledDate`, and sets a new `OriginalDay`. If it is today, its transaction is created with the edit.
- `otherAccountId` follows the rules in `OtherAccountInput.cs`, checked against the Account that the rule has after the edit. Leaving it out removes the other Account, with or without a new payee. If the edit adds, changes or removes one, the new other side, including a payee, applies only to future transactions, whatever `applyTo` says, and needs no choice. So no other Account's past changes. Everything else in the same edit still follows `applyTo`.
- An `endDate` before the next date ends the rule. Continuing it needs a next date from today on, so that no gap is filled.
- If the amount, title, payee or description changes and created transactions still exist, the request has to say in `applyTo` which ones the change applies to. `future` leaves them alone; `all` sets the changed fields, and only those, on every linked one, including those corrected by hand or moved to another Account. If one of them is part of a transfer, a new amount, title or description also changes the other side ([ADR 0019](../docs/adr/0019-recurring-transactions-can-make-transfers.md)), and a new payee neither. Without `applyTo`, the answer is 400 with the code `applyTo.missing` and in `count` how many created ones the change could apply to, and nothing is saved. If only the payee changes, transfers don't count, and no choice is needed if there is nothing else. A new payee is found or created as for transactions, whichever of them it applies to, and the old ones are deleted if nothing else names them. Whether the payee changes is decided by comparing the payees themselves, so neither another spelling of its name nor a rename is a change. What is wrong with the input is reported first, without this code.

`DELETE` on the same path removes one for good. It waits for whoever holds the lock described below and is rejected if they have changed it. It locks the created transactions in the usual order first, because the database would do it in any order. When it is deleted, the database empties the link of the transactions it has created, which otherwise stay as they are.

What it creates is an ordinary transaction with a `RecurringTransactionId`, which can be edited, moved and deleted like any other. The rule points to its payee, which is found or created when the rule is set up, and its transactions get the same one. A payee's name never makes a transfer. With an `OtherAccountId`, each date gets both sides of a transfer, and only the one in the rule's own Account has the link. The database makes sure that a rule never has both a payee and another Account, and that the other one is a different Account in the same Workspace with the same currency (`CK_RecurringTransactions_OtherAccount` and the foreign keys with `OtherAccountWorkspaceId`). `DueTransactions.cs` is the only place that creates them and moves on to the next date: `CreateDueAsync(recurring, …)` handles every date up to and including today in the rule's time zone, but none after the end date. `POST` saves the first one together with the rule if it starts today. For an existing rule, lock its row first with `LockRecurringTransactionAsync`; `CreateDueAsync(id, …)` does all of it in one database transaction. `LastHandledDate` is the last day that has been handled, even if its transaction was moved or deleted since.

## The worker

`Kontorfish.Worker` creates the transactions that are due, directly after starting and then every minute. In the image it is an s6 service that starts after the migrations (`docker/rootfs/etc/s6-overlay/s6-rc.d/worker/`); the AppHost starts it as the resource `worker`. It needs only the database connection and opens no port.

- `FindDueAsync` finds what is due, each in its own time zone. `CreateDueAsync` then locks each recurring transaction and decides again. Several workers can therefore run on one database.
- If one recurring transaction fails, the worker logs it and goes on with the next. If the whole check fails, for example because the database is unreachable, it logs that. It tries both again a minute later.
- After every check that worked, it writes the file in `Kontorfish:WorkerHeartbeatFile`. Only the image sets that. A check works if nothing was due or at least one recurring transaction could be processed. If everything that was due failed, `EnsureTransactionsCanBeCreatedAsync` finds out whether transactions can be created at all: it saves one with fixed values and always rolls it back. If that works, only the recurring transactions are broken, which the log shows, and the check still counts. If it fails, for example because the database is read-only, the check doesn't.
- The container's health check (`docker/healthcheck.mjs`) fails if the process isn't running, no check has worked since it started, or the last one that worked was more than five minutes ago.
- It gets the API's `appsettings.json` through the project reference and can't have its own: publishing fails if both exist.

The integration tests use the real worker (`WorkerTests`). After making something due in the database, they restart it, because it checks directly after starting; waiting for its next check would take up to a minute each time. In every other test it runs along, too.

## Preferences

`GET /api/preferences` reads the signed-in User's Preferences ([ADR 0013](../docs/adr/0013-languages-and-preferences.md)) and `PUT` replaces all of them; unknown or missing values are answered with 400. `Common/Preferences/` holds the entity and one enum per Preference, except for the time zone: that is `automatic` or an IANA name, which `Common/TimeZones/TimeZoneName.cs` checks like the one of a starting balance. They have a table of their own, and a User without a row has everything on `Automatic`, except for the first day of the week, which is never automatic and `Monday` by default ([ADR 0024](../docs/adr/0024-first-day-of-the-week.md)). The API only stores them: the web app applies them and works out what "Automatic" means. To add one, see [`web/CLAUDE.md`](../web/CLAUDE.md#adding-a-preference).

## Health

`GET /api/health` returns 200 when the database is reachable and every migration is applied, and 503 otherwise, with the same body:

```json
{ "status": "healthy", "databaseReachable": true, "migrationsApplied": true, "version": "1.0.0+abc123" }
```
