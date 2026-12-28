using System.Diagnostics.CodeAnalysis;
using System.Globalization;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// Where a part of an Account's or a payee's list of transactions ended, so that the next part continues right after
/// it. It holds the values that decide the order, not only an ID, so that it stays valid when that transaction is edited or
/// deleted.
/// </summary>
/// <param name="Upcoming">Whether it is in the section of upcoming transactions, which is in the opposite order of days.</param>
/// <param name="Date">The transaction's day.</param>
/// <param name="Opening">Whether it is the opening transaction, the last of its day.</param>
/// <param name="CreatedAt">When it was entered; within a day, the one entered last comes first.</param>
/// <param name="Id">Decides between transactions entered at the same moment.</param>
public sealed record TransactionPosition(bool Upcoming, DateOnly Date, bool Opening, DateTimeOffset CreatedAt, Guid Id)
{
    /// <summary>How many transactions a part of a section has at most.</summary>
    public const int PartSize = 50;

    private const char Separator = '.';

    /// <summary>
    /// The transactions that fit into a part, and the position to continue after if there are more. Expects up to one
    /// more than <see cref="PartSize"/>, in the section's order.
    /// </summary>
    public static (IReadOnlyList<T> Part, string? More) Split<T>(
        IReadOnlyList<T> loaded, Func<T, TransactionPosition> positionOf) =>
        loaded.Count > PartSize ? ([.. loaded.Take(PartSize)], positionOf(loaded[PartSize - 1]).ToString()) : (loaded, null);

    /// <summary>The form the API hands out, which clients pass back without reading it.</summary>
    public override string ToString() => string.Join(
        Separator,
        Upcoming ? "u" : "t",
        Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        Opening ? "o" : "n",
        ((CreatedAt.UtcTicks - DateTimeOffset.UnixEpoch.UtcTicks) / TimeSpan.TicksPerMicrosecond).ToString(CultureInfo.InvariantCulture),
        Id.ToString("N"));

    public static bool TryParse(string? value, [NotNullWhen(true)] out TransactionPosition? position)
    {
        position = null;
        var parts = value?.Split(Separator);
        if (parts is not [var section and ("u" or "t"), var day, var type and ("o" or "n"), var micros, var id]
            || !DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            || !long.TryParse(micros, NumberStyles.None, CultureInfo.InvariantCulture, out var microseconds)
            || microseconds > (DateTimeOffset.MaxValue.UtcTicks - DateTimeOffset.UnixEpoch.UtcTicks) / TimeSpan.TicksPerMicrosecond
            || !Guid.TryParseExact(id, "N", out var guid))
        {
            return false;
        }

        position = new TransactionPosition(
            section == "u",
            date,
            type == "o",
            DateTimeOffset.UnixEpoch.AddTicks(microseconds * TimeSpan.TicksPerMicrosecond),
            guid);
        return true;
    }
}
