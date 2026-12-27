using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Tests.Testing;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class OtherSidesQueryTests
{
    [Fact]
    public async Task Each_transaction_comes_with_the_other_side_of_its_own_transfer_and_that_sides_Account()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var db = InMemoryDatabase.Create();
        var (checking, savings, visa) = (AddAccount("Checking"), AddAccount("Savings"), AddAccount("Visa"));
        Add("Groceries", 1);
        db.AddOtherSide(Add("Savings plan", 2), savings.Id);
        db.AddOtherSide(Add("Card bill", 3), visa.Id);
        await db.SaveChangesAsync(ct);

        var found = await db.Transactions.Where(t => t.AccountId == checking.Id).WithOtherSides(db)
            .OrderBy(sides => sides.Transaction.Amount)
            .Select(sides => new
            {
                sides.Transaction.Title,
                Amount = sides.Other == null ? (long?)null : sides.Other.Amount,
                Account = sides.OtherAccount == null ? null : sides.OtherAccount.Name,
            })
            .ToListAsync(ct);

        Assert.Equal(
            [("Groceries", null, null), ("Savings plan", -2, "Savings"), ("Card bill", -3, "Visa")],
            found.Select(sides => (sides.Title, sides.Amount, sides.Account)));

        Account AddAccount(string name)
        {
            var account = new Account { WorkspaceId = Guid.NewGuid(), Name = name, Type = AccountType.Checking, Currency = "EUR" };
            db.Accounts.Add(account);
            return account;
        }

        Transaction Add(string title, long amount)
        {
            var transaction = new Transaction
            {
                AccountId = checking.Id,
                Type = TransactionType.Ordinary,
                Date = new DateOnly(2026, 12, 1),
                Amount = amount,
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
