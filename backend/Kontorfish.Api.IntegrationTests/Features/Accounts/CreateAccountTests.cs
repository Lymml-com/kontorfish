using System.Text.Json;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.Accounts;

public sealed class CreateAccountTests(SharedApp sharedApp)
{
    [Theory]
    [InlineData("checking")]
    [InlineData("savings")]
    [InlineData("creditCard")]
    [InlineData("cash")]
    [InlineData("other")]
    public async Task Creates_an_Account_of_every_type_with_its_name_trimmed(string type)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            using var response = await AccountsApi.PostAccountAsync(browser, new { name = "  My Account ", type, currency = "EUR" }, ct);

            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var created = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            var account = Assert.Single(await AccountsApi.ListAccountsAsync(browser, ct));
            Assert.Equal(created.GetProperty("id").GetGuid(), account.GetProperty("id").GetGuid());
            Assert.Equal("My Account", account.GetProperty("name").GetString());
            Assert.Equal(type, account.GetProperty("type").GetString());
            Assert.Equal("EUR", account.GetProperty("currency").GetString());
        }
    }

    [Fact]
    public async Task A_name_that_another_Account_in_the_Workspace_has_is_rejected_whatever_its_case_and_surrounding_spaces()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Müll & Öl", ct);

            foreach (var name in (string[])["Müll & Öl", "MÜLL & ÖL", " \tmüll & öl "])
            {
                await AssertRejectedAsync(browser, new { name, type = "cash", currency = "EUR" }, ["#/name name.taken {}"], ct);
            }

            await AccountsApi.CreateAccountAsync(browser, "Mull & Ol", ct);
            Assert.Equal(2, (await AccountsApi.ListAccountsAsync(browser, ct)).Count);
        }
    }

    [Fact]
    public async Task Accounts_in_different_Workspaces_can_have_the_same_name()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await AccountsApi.CreateAccountAsync(admin, "Savings", ct);
            await AccountsApi.CreateAccountAsync(other, "Savings", ct);

            Assert.Equal(["Savings"], await AccountsApi.ListNamesAsync(admin, ct));
            Assert.Equal(["Savings"], await AccountsApi.ListNamesAsync(other, ct));
        }
    }

    [Fact]
    public async Task Only_one_of_several_requests_at_the_same_time_gets_the_name()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            for (var round = 0; round < 10; round++)
            {
                string[] names = [$"Savings {round}", $"SAVINGS {round}", $"savings {round}", $" Savings {round} "];
                var responses = await Task.WhenAll(names.Select(
                    name => AccountsApi.PostAccountAsync(browser, new { name, type = "savings", currency = "EUR" }, ct)));

                Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Created);
                foreach (var rejected in responses.Where(response => response.StatusCode != HttpStatusCode.Created))
                {
                    Assert.Equal(["#/name name.taken {}"], await InputErrors.ReadAsync(rejected, ct));
                }
            }

            Assert.Equal(10, (await AccountsApi.ListAccountsAsync(browser, ct)).Count);
        }
    }

    [Fact]
    public async Task A_name_that_an_overlapping_request_takes_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var renaming = await db.Database.BeginTransactionAsync(ct);
            await db.Accounts.ExecuteUpdateAsync(update => update.SetProperty(a => a.Name, "Purse"), ct);
            var creating = AccountsApi.PostAccountAsync(browser, new { name = "purse", type = "cash", currency = "EUR" }, ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(creating.IsCompleted);
            await renaming.CommitAsync(ct);
            using var created = await creating;

            Assert.Equal(["#/name name.taken {}"], await InputErrors.ReadAsync(created, ct));
        }
    }

    [Fact]
    public async Task Names_are_limited_to_100_characters_after_trimming()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, $" {new string('a', 100)} ", ct);

            await AssertRejectedAsync(
                browser, new { name = new string('a', 101), type = "cash", currency = "EUR" }, ["""#/name name.tooLong {"max":100}"""], ct);
            await AssertRejectedAsync(browser, new { name = " \t ", type = "cash", currency = "EUR" }, ["#/name name.missing {}"], ct);
            await AssertRejectedAsync(browser, new { type = "cash", currency = "EUR" }, ["#/name name.missing {}"], ct);
            Assert.Single(await AccountsApi.ListAccountsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Only_EUR_is_accepted_as_the_currency()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            const string unsupported = """#/currency currency.unsupported {"supported":["EUR"]}""";
            await AssertRejectedAsync(browser, new { name = "Dollars", type = "cash", currency = "USD" }, [unsupported], ct);
            await AssertRejectedAsync(browser, new { name = "Lower case", type = "cash", currency = "eur" }, [unsupported], ct);
            await AssertRejectedAsync(browser, new { name = "None", type = "cash" }, [unsupported], ct);
            Assert.Empty(await AccountsApi.ListAccountsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task An_unknown_or_missing_type_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            object[] accounts =
            [
                new { name = "Unknown", type = "loan", currency = "EUR" },
                new { name = "Number", type = 99, currency = "EUR" },
                new { name = "Number as text", type = "99", currency = "EUR" },
                new { name = "Missing", currency = "EUR" },
            ];
            foreach (var account in accounts)
            {
                using var response = await AccountsApi.PostAccountAsync(browser, account, ct);
                Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            }

            Assert.Empty(await AccountsApi.ListAccountsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData(123456L)]
    [InlineData(-5L)]
    [InlineData(1_000_000_000_000L)]
    [InlineData(-1_000_000_000_000L)]
    public async Task A_starting_balance_becomes_the_opening_transaction_on_the_day_it_is_in_the_browser(long amount)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var before = DateTimeOffset.UtcNow;
            using var response = await AccountsApi.PostAccountAsync(
                browser, WithStartingBalance(new { amount, timeZone = "Pacific/Kiritimati" }), ct);
            var after = DateTimeOffset.UtcNow;

            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var account = Assert.Single(await AccountsApi.ListAccountsInAsync(browser, "Pacific/Kiritimati", ct));
            Assert.Equal(amount, account.GetProperty("balance").GetInt64());
            await using var db = await Database.OpenAsync(app, ct);
            var opening = Assert.Single(await db.Transactions.ToListAsync(ct));
            Assert.Equal(
                (TransactionType.Opening, amount, "EUR", "Pacific/Kiritimati"),
                (opening.Type, opening.Amount, opening.Currency, opening.TimeZone));
            // PostgreSQL rounds to microseconds.
            Assert.InRange(opening.CreatedAt, before.AddMilliseconds(-1), after.AddMilliseconds(1));
            // Kiritimati is 14 hours ahead of UTC all year.
            Assert.Equal(DateOnly.FromDateTime(opening.CreatedAt.UtcDateTime.AddHours(14)), opening.Date);
        }
    }

    [Fact]
    public async Task Without_a_starting_balance_or_with_0_there_is_no_transaction_and_the_balance_is_0()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Left out", ct);
            foreach (var (name, startingBalance) in ((string, object?)[])[("None", null), ("Zero", new { amount = 0, timeZone = "UTC" })])
            {
                using var response = await AccountsApi.PostAccountAsync(
                    browser, new { name, type = "checking", currency = "EUR", startingBalance }, ct);
                Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            }

            var accounts = await AccountsApi.ListAccountsAsync(browser, ct);
            Assert.Equal([0, 0, 0], accounts.Select(account => account.GetProperty("balance").GetInt64()));
            await using var db = await Database.OpenAsync(app, ct);
            Assert.Empty(await db.Transactions.ToListAsync(ct));
        }
    }

    [Fact]
    public async Task An_invalid_starting_balance_is_rejected_together_with_the_Account()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            const string tooLarge = """#/startingBalance/amount startingBalance.tooLarge {"max":1000000000000,"currency":"EUR"}""";
            const string unknownTimeZone = "#/startingBalance/timeZone timeZone.unknown {}";
            (object StartingBalance, string[] Errors)[] invalid =
            [
                (new { amount = 1_000_000_000_001, timeZone = "UTC" }, [tooLarge]),
                (new { amount = -1_000_000_000_001, timeZone = "UTC" }, [tooLarge]),
                (new { amount = long.MinValue, timeZone = "UTC" }, [tooLarge]),
                (new { amount = 1, timeZone = "Mars/Olympus_Mons" }, [unknownTimeZone]),
            ];
            foreach (var (startingBalance, errors) in invalid)
            {
                await AssertRejectedAsync(browser, WithStartingBalance(startingBalance), errors, ct);
            }

            object[] malformed =
            [
                new { amount = 0.5, timeZone = "UTC" },
                new { amount = "100", timeZone = "UTC" },
                new { amount = 100 },
                new { timeZone = "UTC" },
            ];
            foreach (var startingBalance in malformed)
            {
                using var response = await AccountsApi.PostAccountAsync(browser, WithStartingBalance(startingBalance), ct);
                Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            }

            Assert.Empty(await AccountsApi.ListAccountsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Everything_that_is_wrong_with_an_Account_is_reported_at_once()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AssertRejectedAsync(
                browser,
                new { type = "cash", currency = "USD", startingBalance = new { amount = long.MaxValue, timeZone = "" } },
                [
                    "#/name name.missing {}",
                    """#/currency currency.unsupported {"supported":["EUR"]}""",
                    """#/startingBalance/amount startingBalance.tooLarge {"max":1000000000000,"currency":"USD"}""",
                    "#/startingBalance/timeZone timeZone.unknown {}",
                ],
                ct);
            await AssertRejectedAsync(
                browser,
                new { name = "None", type = "cash", startingBalance = new { amount = long.MaxValue, timeZone = "UTC" } },
                [
                    """#/currency currency.unsupported {"supported":["EUR"]}""",
                    """#/startingBalance/amount startingBalance.tooLarge {"max":1000000000000,"currency":null}""",
                ],
                ct);

            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            await AssertRejectedAsync(
                browser,
                new { name = "wallet", type = "cash", currency = "USD" },
                ["#/name name.taken {}", """#/currency currency.unsupported {"supported":["EUR"]}"""],
                ct);
        }
    }

    [Fact]
    public async Task The_database_allows_only_one_opening_transaction_per_Account()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            using var response = await AccountsApi.PostAccountAsync(
                browser, WithStartingBalance(new { amount = 100, timeZone = "UTC" }), ct);
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);

            await using var db = await Database.OpenAsync(app, ct);
            var account = await db.Accounts.SingleAsync(ct);
            account.Transactions.Add(new Transaction
            {
                Type = TransactionType.Opening,
                Date = new DateOnly(2027, 1, 1),
                Amount = 1,
                Currency = account.Currency,
                CreatedAt = DateTimeOffset.UtcNow,
                TimeZone = "UTC",
            });
            var exception = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync(ct));

            Assert.Equal(PostgresErrorCodes.UniqueViolation, Assert.IsType<PostgresException>(exception.InnerException).SqlState);
        }
    }

    [Fact]
    public async Task The_database_rejects_a_transaction_in_another_currency_than_its_Account()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            using var response = await AccountsApi.PostAccountAsync(
                browser, WithStartingBalance(new { amount = 100, timeZone = "UTC" }), ct);
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);

            await using var db = await Database.OpenAsync(app, ct);
            // In SQL, because EF Core would replace the currency with the Account's.
            var exception = await Assert.ThrowsAsync<PostgresException>(
                () => db.Database.ExecuteSqlAsync($"""UPDATE "Transactions" SET "Currency" = 'USD'""", ct));

            Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, exception.SqlState);
        }
    }

    [Fact]
    public async Task A_User_cannot_create_an_Account_in_a_Workspace_they_are_not_a_member_of()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var account = new { name = "Intruder", type = "cash", currency = "EUR" };
            object[] attempts =
            [
                account,
                new { name = " ", type = "cash", currency = "USD" },
            ];
            foreach (var workspace in (Guid[])[othersWorkspace, Guid.NewGuid()])
            {
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var attempt in attempts)
                {
                    using var response = await AccountsApi.PostAccountAsync(admin, attempt, ct, workspace);
                    Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
                }
            }

            Assert.Empty(await AccountsApi.ListAccountsAsync(other, ct));
            using var own = await AccountsApi.PostAccountAsync(other, account, ct, othersWorkspace);
            Assert.Equal(HttpStatusCode.Created, own.StatusCode);
            Assert.Equal(["Intruder"], await AccountsApi.ListNamesAsync(other, ct));
        }
    }

    private static object WithStartingBalance(object? startingBalance) =>
        new { name = "Main", type = "checking", currency = "EUR", startingBalance };

    private static async Task AssertRejectedAsync(HttpClient browser, object account, string[] errors, CancellationToken ct)
    {
        using var response = await AccountsApi.PostAccountAsync(browser, account, ct);
        Assert.Equal(errors, await InputErrors.ReadAsync(response, ct));
    }
}
