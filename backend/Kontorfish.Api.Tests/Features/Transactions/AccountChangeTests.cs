using Kontorfish.Api.Features.Transactions.EditTransaction;

namespace Kontorfish.Api.Tests.Features.Transactions;

public sealed class AccountChangeTests
{
    private static readonly AccountScope From = new(Guid.NewGuid(), "EUR");

    [Fact]
    public void Another_Account_with_the_same_Workspace_and_currency_is_accepted() =>
        Assert.Null(AccountChange.Check(From, From with { }));

    [Fact]
    public void Every_other_Account_is_rejected()
    {
        Assert.Equal("account.unknown", AccountChange.Check(From, null)?.Code);
        Assert.Equal("account.otherWorkspace", AccountChange.Check(From, From with { WorkspaceId = Guid.NewGuid() })?.Code);
        Assert.Equal("account.otherCurrency", AccountChange.Check(From, From with { Currency = "JPY" })?.Code);
    }
}
