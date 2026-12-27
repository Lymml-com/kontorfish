using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class TransactionSidesTests
{
    [Fact]
    public void Are_as_read_only_with_the_versions_of_both_sides()
    {
        using var db = InMemoryDatabase.Create();
        var side = AddSide(db, version: 7);
        var other = AddSide(db, version: 8);
        var transfer = new TransactionSides(side, other);
        var expense = new TransactionSides(side, null);

        Assert.True(transfer.AreAsRead(7, 8));
        Assert.False(transfer.AreAsRead(6, 8));
        Assert.False(transfer.AreAsRead(7, 9));
        Assert.False(transfer.AreAsRead(7, null));
        Assert.True(expense.AreAsRead(7, null));
        Assert.False(expense.AreAsRead(6, null));
        Assert.False(expense.AreAsRead(7, 8));
    }

    private static Transaction AddSide(KontorfishDbContext db, uint version)
    {
        var side = new Transaction
        {
            Type = TransactionType.Ordinary,
            Date = new DateOnly(2026, 12, 1),
            Amount = 1,
            Currency = "EUR",
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "UTC",
        };
        // Only the database sets it.
        db.Entry(side).Property(t => t.Version).CurrentValue = version;
        return side;
    }
}
