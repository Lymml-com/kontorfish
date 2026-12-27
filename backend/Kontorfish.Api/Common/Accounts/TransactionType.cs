using System.Text.Json;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Accounts;

[JsonConverter(typeof(TransactionTypeConverter))]
public enum TransactionType
{
    /// <summary>Brings an Account to its starting balance. Reports on income and spending must leave it out.</summary>
    Opening,

    /// <summary>
    /// Either side of a transfer if it has an <see cref="Transaction.OtherSideId"/>, which reports on income and spending
    /// must leave out as well. Otherwise an expense if its amount is negative, and income if not.
    /// </summary>
    Ordinary,
}

internal sealed class TransactionTypeConverter()
    : JsonStringEnumConverter<TransactionType>(JsonNamingPolicy.CamelCase, allowIntegerValues: false);
