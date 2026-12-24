using System.Text.Json;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.RecurringTransactions;

/// <summary>What the number in a recurring transaction's interval counts.</summary>
[JsonConverter(typeof(IntervalUnitConverter))]
public enum IntervalUnit
{
    Weeks,
    Months,
    Years,
}

// Without integers, because any number would be accepted.
internal sealed class IntervalUnitConverter()
    : JsonStringEnumConverter<IntervalUnit>(JsonNamingPolicy.CamelCase, allowIntegerValues: false);
