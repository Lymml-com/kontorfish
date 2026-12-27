using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Kontorfish.Api.Tests.Testing;

/// <summary>
/// A <see cref="KontorfishDbContext"/> on an empty in-memory database of its own, to unit-test which rows a query returns.
/// It runs no SQL and enforces no constraints (foreign keys, unique indexes, lengths), nor does it behave like PostgreSQL
/// (comparison, ordering, transactions); the integration tests check those.
/// </summary>
internal static class InMemoryDatabase
{
    public static KontorfishDbContext Create() =>
        new(new DbContextOptionsBuilder<KontorfishDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            // It has no transactions, and fails by default if a handler begins one.
            .ConfigureWarnings(warnings => warnings.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);
}
