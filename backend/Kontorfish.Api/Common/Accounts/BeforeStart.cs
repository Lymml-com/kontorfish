using System.Globalization;
using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// When saving needs the User to accept that a transaction is dated before the opening transaction of its Account. The
/// starting balance may already include it, so that it would count twice.
/// </summary>
public static class BeforeStart
{
    /// <param name="start">The day of the opening transaction of the Account it is saved in, or <c>null</c> if it has none.</param>
    /// <param name="date">The day it is saved with.</param>
    /// <param name="changed">Whether it is new, or its date or Account differs from what was saved. Other edits don't warn again.</param>
    /// <param name="account">The Account's name if it is one side of a transfer, because the other side can be affected instead.</param>
    /// <returns>The warning, or <c>null</c> if it can be saved without one.</returns>
    public static InputError? CheckTransaction(DateOnly? start, DateOnly date, bool changed, string? account = null) =>
        changed && date < start ? Warning(start.Value, account) : null;

    /// <param name="previous">The day of the opening transaction before saving, or <c>null</c> if it is being added.</param>
    /// <param name="start">The day it is saved with.</param>
    /// <param name="latestBefore">The latest day of another transaction of the Account before <paramref name="start"/>, if any.</param>
    /// <returns>The warning, or <c>null</c> if no transaction ends up before it that wasn't before it already.</returns>
    public static InputError? CheckStart(DateOnly? previous, DateOnly start, DateOnly? latestBefore) =>
        latestBefore is { } latest && !(latest < previous) ? Warning(start) : null;

    private static InputError Warning(DateOnly start, string? account = null)
    {
        var values = new Dictionary<string, object> { ["start"] = start };
        if (account is not null)
        {
            values["account"] = account;
        }

        return new InputError(
            DatedInput.DateField,
            "date.beforeStart",
            values,
            string.Create(
                CultureInfo.InvariantCulture,
                $"The Account starts on {start:yyyy-MM-dd}. Send acceptBeforeStart to save it anyway."));
    }
}
