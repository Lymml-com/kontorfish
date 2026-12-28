using System.Text.Json;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.RecurringTransactions.EditRecurringTransaction;

/// <summary>Which transactions a new amount, title, payee or description of a recurring transaction applies to.</summary>
[JsonConverter(typeof(ApplyToConverter))]
public enum ApplyTo
{
    /// <summary>Only those that it creates from now on.</summary>
    Future,

    /// <summary>
    /// Those that it has already created too, including those corrected by hand. For a transfer, the amount,
    /// title and description also change the other side, and the payee changes nothing. Changing the payee to another
    /// Account, or that Account to anything else, still applies only to the future.
    /// </summary>
    All,
}

// Without integers, because any number would be accepted.
internal sealed class ApplyToConverter() : JsonStringEnumConverter<ApplyTo>(JsonNamingPolicy.CamelCase, allowIntegerValues: false);
