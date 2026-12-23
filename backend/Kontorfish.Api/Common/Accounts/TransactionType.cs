using System.Text.Json;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Accounts;

[JsonConverter(typeof(TransactionTypeConverter))]
public enum TransactionType
{
    /// <summary>Brings an Account to its starting balance. Reports on income and spending must leave it out.</summary>
    Opening,

    /// <summary>An expense if its amount is negative, otherwise income.</summary>
    Ordinary,
}

internal sealed class TransactionTypeConverter()
    : JsonStringEnumConverter<TransactionType>(JsonNamingPolicy.CamelCase, allowIntegerValues: false);
