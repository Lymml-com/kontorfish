using System.Text.Json;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>A label the User chooses. It doesn't change how an Account behaves.</summary>
[JsonConverter(typeof(AccountTypeConverter))]
public enum AccountType
{
    Checking,
    Savings,
    CreditCard,
    Cash,
    Other,
}

// Without integers, because any number would be accepted.
internal sealed class AccountTypeConverter()
    : JsonStringEnumConverter<AccountType>(JsonNamingPolicy.CamelCase, allowIntegerValues: false);
