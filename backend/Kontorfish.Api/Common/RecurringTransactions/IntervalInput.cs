using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.RecurringTransactions;

/// <summary>The rules for how often a recurring transaction repeats.</summary>
public static class IntervalInput
{
    public const int MinCount = 1;
    public const int MaxCount = 100;

    /// <summary>
    /// Says everything that is wrong with the interval. The request has to call the fields <c>intervalCount</c> and
    /// <c>intervalUnit</c>.
    /// </summary>
    public static IEnumerable<InputError> Check(long? count, IntervalUnit? unit)
    {
        if (count is null)
        {
            yield return new InputError("#/intervalCount", "intervalCount.missing", "The number in the interval is missing.");
        }
        else if (count is < MinCount or > MaxCount)
        {
            yield return new InputError(
                "#/intervalCount",
                "intervalCount.outOfRange",
                new Dictionary<string, object> { ["min"] = MinCount, ["max"] = MaxCount },
                $"The number in the interval has to be from {MinCount} to {MaxCount}.");
        }

        if (unit is null)
        {
            yield return new InputError(
                "#/intervalUnit", "intervalUnit.missing", "The interval has to be in weeks, months or years.");
        }
    }
}
