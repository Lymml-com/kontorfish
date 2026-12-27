using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class BeforeStartTests
{
    private static readonly DateOnly Start = new(2026, 12, 1);

    [Fact]
    public void A_new_or_moved_transaction_before_the_start_is_a_warning_with_the_start()
    {
        var warning = BeforeStart.CheckTransaction(Start, new DateOnly(2026, 11, 30), changed: true);

        Assert.Equal(("#/date", "date.beforeStart"), (warning?.Pointer, warning?.Code));
        Assert.Equal(Start, warning?.Params["start"]);
    }

    [Fact]
    public void Only_the_warning_about_a_side_of_a_transfer_names_its_Account()
    {
        var date = new DateOnly(2026, 11, 30);

        Assert.Equal("Savings", BeforeStart.CheckTransaction(Start, date, changed: true, "Savings")?.Params["account"]);
        Assert.DoesNotContain("account", BeforeStart.CheckTransaction(Start, date, changed: true)!.Params.Keys);
    }

    [Fact]
    public void A_transaction_on_or_after_the_start_or_in_an_Account_without_one_is_not()
    {
        Assert.Null(BeforeStart.CheckTransaction(Start, Start, changed: true));
        Assert.Null(BeforeStart.CheckTransaction(Start, new DateOnly(2026, 12, 2), changed: true));
        Assert.Null(BeforeStart.CheckTransaction(null, new DateOnly(1900, 1, 1), changed: true));
    }

    [Fact]
    public void Other_edits_of_a_transaction_already_before_the_start_are_not() =>
        Assert.Null(BeforeStart.CheckTransaction(Start, new DateOnly(2026, 11, 30), changed: false));

    [Fact]
    public void A_start_that_puts_a_transaction_before_it_is_a_warning_with_the_new_start()
    {
        var added = BeforeStart.CheckStart(previous: null, Start, latestBefore: new DateOnly(1900, 1, 1));
        var moved = BeforeStart.CheckStart(previous: new DateOnly(2026, 11, 1), Start, latestBefore: new DateOnly(2026, 11, 1));

        Assert.Equal(Start, added?.Params["start"]);
        Assert.Equal(Start, moved?.Params["start"]);
    }

    [Fact]
    public void A_start_with_nothing_before_it_that_was_not_before_already_is_not()
    {
        Assert.Null(BeforeStart.CheckStart(previous: null, Start, latestBefore: null));
        Assert.Null(BeforeStart.CheckStart(previous: new DateOnly(2026, 11, 1), Start, latestBefore: new DateOnly(2026, 10, 31)));
        Assert.Null(BeforeStart.CheckStart(previous: new DateOnly(2026, 12, 5), Start, latestBefore: new DateOnly(2026, 11, 30)));
    }
}
