using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Tests.Testing;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Common.RecurringTransactions;

/// <summary>Which transactions a change to all of a recurring one reaches.</summary>
public sealed class CreatedTransactionsTests
{
    [Fact]
    public async Task Finds_those_that_the_recurring_one_created_and_the_other_sides_of_its_transfers()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var db = InMemoryDatabase.Create();
        var (rent, savings) = (Guid.NewGuid(), Guid.NewGuid());
        Add("Expense", savings);
        db.AddOtherSide(Add("Transfer", savings), Guid.NewGuid());
        db.AddOtherSide(Add("Of another rule", rent), Guid.NewGuid());
        db.AddOtherSide(Add("By hand", null), Guid.NewGuid());
        await db.SaveChangesAsync(ct);

        var created = db.CreatedBy(savings);

        Assert.Equal(["Expense", "Transfer"], await created.Select(t => t.Title).Order().ToListAsync(ct));
        var other = await db.OtherSidesOf(created).SingleAsync(ct);
        Assert.Equal(("Transfer", 1, null), (other.Title, other.Amount, other.RecurringTransactionId));

        Transaction Add(string title, Guid? recurringId)
        {
            var transaction = new Transaction
            {
                RecurringTransactionId = recurringId,
                Type = TransactionType.Ordinary,
                Date = new DateOnly(2026, 12, 1),
                Amount = -1,
                Currency = "EUR",
                Title = title,
                CreatedAt = DateTimeOffset.UnixEpoch,
                TimeZone = "UTC",
            };
            db.Transactions.Add(transaction);
            return transaction;
        }
    }
}
