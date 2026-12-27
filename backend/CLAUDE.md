# Backend

.NET 11 API in vertical slices. Read before changing structure: [ADR 0005](../docs/adr/0005-code-structure.md) (slices, no mediator) and [ADR 0006](../docs/adr/0006-aspire-for-development-and-integration-tests.md) (Aspire, integration tests). Commands and the project list are in [README.md](README.md).

## Rules

- One use case = one folder: `Kontorfish.Api/Features/<Feature>/<UseCase>/`. It holds the endpoint, the request and response types and the handler.
- A slice never uses another slice's types, not even one in the same feature. Duplicate small things instead.
- Code shared on purpose goes in `Kontorfish.Api/Common/` (not `Shared`: the analyzers reject that name). `Common` never uses a slice.
- Read and save what belongs to a Workspace only through `Common/Workspaces/WorkspaceMembership.cs` or a query built on it, such as `AccountsOf`. Answer 404 if the User isn't a member, before validating the input. Nothing enforces this rule, so cover it with an integration test and unit-test the query on `InMemoryDatabase`.
- The first change wins ([ADR 0016](../docs/adr/0016-first-change-wins.md)): an edit or deletion sends the version that was read, and gets 409 if it is outdated, after the 404 check and before validating the input. Check the version again in the statement that saves, because another change may overlap, or compare it under the lock if the slice takes one, before anything else changes the row. `EditTransaction` and `DeleteTransaction` are the reference, and `EditRecurringTransaction` for a lock.
- No mediator library (MediatR or similar). The endpoint calls its handler directly.
- Architecture tests in `Kontorfish.Api.Tests/Architecture/` enforce the other rules. If one fails, fix the code, not the test.

## Adding a slice

Copy the reference slice `Kontorfish.Api/Features/Health/GetHealth/`.

1. Create `Kontorfish.Api/Features/<Feature>/<UseCase>/`, namespace `Kontorfish.Api.Features.<Feature>.<UseCase>`.
2. Add `<UseCase>Request.cs` (if the use case takes input) and `<UseCase>Response.cs` as records. Give every type in them a name that no other slice uses: the OpenAPI document silently merges types with the same name.
3. Add `<UseCase>Handler.cs`: a sealed class that takes its dependencies (for example `KontorfishDbContext`) in its constructor and exposes `HandleAsync`.
4. Add `<UseCase>Endpoint.cs`: a `public sealed class <UseCase>Endpoint : IEndpoint` with no constructor parameters. In `MapEndpoint`, map one route relative to `/api`, take dependencies as lambda parameters, create the handler with `new` and call it. Add `.WithName("<UseCase>")`, `.WithTags("<Feature>")` and a `.Produces<T>(status)` for every response that the return type doesn't declare, so the OpenAPI contract is complete (`Results<...>` and typed results such as `Ok<T>` declare theirs, but never the 401). The endpoint needs a session by default and then answers 401 without one; add `.AllowAnonymous()` and an entry in `OpenEndpointsTests` only if it must work before signing in.
5. Don't register anything: `EndpointDiscovery` finds every `IEndpoint` at startup.
6. Tests: an integration test in `Kontorfish.Api.IntegrationTests/Features/<Feature>/<UseCase>Tests.cs` that calls the route over HTTP (see `GetHealthTests.cs`). Take `SharedApp` in the constructor and call `GetNewInstanceAsync`, which empties the database; start an own app with `KontorfishApp.StartAsync` only if the test stops a resource or depends on how the app starts. Then unit tests in `Kontorfish.Api.Tests` for the slice's behavior (see its `GetHealthTests.cs`), enough to keep CI's minimum line coverage, which only counts unit tests. Test a handler that reads the database on `InMemoryDatabase.Create()` (see `GetTransactionHandlerTests.cs`), including what a User of another Workspace can't reach; don't exclude queries from coverage. Don't test what ASP.NET Core, EF Core or Aspire do themselves.
7. If the slice needs a schema change, add a migration (command in the README).
8. The build rewrites the OpenAPI document in `web/openapi/`. From `web/`, run `npm run contract:generate` and commit the document and the generated client with the slice. The tag decides which web domain's client gets the endpoint; a new tag needs its own entry in `web/orval.config.ts` (see `web/CLAUDE.md`). If another web domain needs the endpoint too, give it both tags, like `GetAccount`.
9. From `backend/`: `dotnet build Kontorfish.slnx`, `dotnet format Kontorfish.slnx --verify-no-changes`, `dotnet test --solution Kontorfish.slnx`.

## Reporting invalid input

A slice answers invalid input with 400 and a list of errors, each with a code ([ADR 0014](../docs/adr/0014-api-errors.md)); `CreateAccount` is the reference.

1. In the handler, return `new InvalidInput(errors)` (`Common/Errors/`) and add `InvalidInput` to the `Results<...>` of the return type, which also puts the 400 into the OpenAPI document. Collect every `InputError` before answering, so that the User can fix them all at once.
2. An `InputError` has a JSON Pointer to the field (`#/startingBalance/amount`), a code such as `name.tooLong`, the values its message needs (limits, allowed values) and an English `detail` for developers. Never change what a code means.
3. In the integration test, check pointer, code and values with `InputErrors.ReadAsync`.
4. Add the message as `inputError.<code>` to `en.json` and `de.json` of the web domain that shows it; see "Messages for invalid input" in [`web/CLAUDE.md`](../web/CLAUDE.md#messages-for-invalid-input). Until then, the web app shows a general message.

Sign-up's errors come from ASP.NET Core Identity and keep its codes, such as `PasswordTooShort`; `Common/Authentication/SignUpErrors.cs` adds the field and the values.

A body that can't be read, for example without a required property, gets ASP.NET Core's own 400 without codes. Don't rebuild that; the web app shows the general message for it.
