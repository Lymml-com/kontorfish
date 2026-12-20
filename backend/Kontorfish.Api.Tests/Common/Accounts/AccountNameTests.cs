using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class AccountNameTests
{
    [Fact]
    public void Trims_the_name_before_checking_its_length()
    {
        var longest = new string('a', 100);

        Assert.True(AccountName.TryParse($" \t{longest} ", out var name, out _));

        Assert.Equal(longest, name);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" \t ")]
    public void Rejects_a_missing_name(string? input)
    {
        Assert.False(AccountName.TryParse(input, out _, out var error));

        Assert.Equal("Enter a name.", error);
    }

    [Fact]
    public void Rejects_a_name_over_100_characters()
    {
        Assert.False(AccountName.TryParse(new string('a', 101), out _, out var error));

        Assert.Equal("The name can have at most 100 characters.", error);
    }
}
