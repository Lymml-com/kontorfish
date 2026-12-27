using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>What the database refuses to save, whatever the API does.</summary>
public sealed class TransferLinkTests(SharedApp sharedApp)
{
    private const string OtherSide = "FK_Transactions_Transactions_OtherSide";
    private const string Transfer = "CK_Transactions_Transfer";

    [Fact]
    public async Task A_side_is_always_linked_to_exactly_one_other_that_links_back()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var side = await TransfersApi.RecordAsync(browser, checking, savings, -100, ct);
            var other = Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
            var expense = await TransactionsApi.RecordAsync(browser, checking, "Coffee", -350, new DateOnly(2026, 12, 1), ct);

            // Linked to nothing, to a transaction that doesn't link back, and to one that is linked to another.
            await AssertRefusedAsync(OtherSide, db => LinkAsync(db, expense, Guid.NewGuid()));
            await AssertRefusedAsync(OtherSide, db => LinkAsync(db, side, expense));
            await AssertRefusedAsync(OtherSide, db => LinkAsync(db, expense, side));
            await AssertRefusedAsync(Transfer, db => LinkAsync(db, expense, expense));
            // Only one half of it left, or unlinked.
            await AssertRefusedAsync(OtherSide, db => db.Transactions.Where(t => t.Id == other).ExecuteDeleteAsync(ct));
            await AssertRefusedAsync(OtherSide, db => LinkAsync(db, side, null));

            Assert.Equal((-450, 2), await CountAsync(checking));
            Assert.Equal((100, 1), await CountAsync(savings));

            async Task<(long, int)> CountAsync(Guid account)
            {
                var (balance, transactions) = await TransfersApi.ReadAsync(browser, account, ct);
                return (balance, transactions.Count);
            }
        }

        Task<int> LinkAsync(KontorfishDbContext db, Guid id, Guid? otherSide) =>
            db.Transactions.Where(t => t.Id == id).ExecuteUpdateAsync(update => update.SetProperty(t => t.OtherSideId, otherSide), ct);

        async Task AssertRefusedAsync(string constraint, Func<KontorfishDbContext, Task<int>> change)
        {
            await using var db = await Database.OpenAsync(app, ct);
            var refused = await Assert.ThrowsAsync<PostgresException>(() => change(db));
            Assert.Equal(constraint, refused.ConstraintName);
        }
    }

    [Fact]
    public async Task A_side_has_no_payee_and_is_never_a_starting_balance()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);

            foreach (var (type, payee) in (ValueTuple<TransactionType, string?>[])[(TransactionType.Ordinary, "Bank"), (TransactionType.Opening, null)])
            {
                await using var db = await Database.OpenAsync(app, ct);
                var workspaceId = await db.Accounts.Where(a => a.Id == checking).Select(a => a.WorkspaceId).SingleAsync(ct);
                var side = new Transaction
                {
                    AccountId = checking,
                    Type = type,
                    Date = new DateOnly(2026, 12, 1),
                    Amount = -100,
                    Currency = "EUR",
                    Payee = payee is null ? null : new Payee { WorkspaceId = workspaceId, Name = payee },
                    CreatedAt = DateTimeOffset.UnixEpoch,
                    TimeZone = "UTC",
                };
                db.Transactions.Add(side);
                db.AddOtherSide(side, savings);

                var refused = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync(ct));

                Assert.Equal(Transfer, Assert.IsType<PostgresException>(refused.InnerException).ConstraintName);
            }

            Assert.Empty((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
            Assert.Empty((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
        }
    }
}
