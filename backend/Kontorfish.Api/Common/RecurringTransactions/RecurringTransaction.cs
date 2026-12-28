using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Common.RecurringTransactions;

/// <summary>
/// A rule that adds the same expense, income or transfer at regular intervals (ADR 0015, ADR 0019). It is not a transaction
/// and never counts towards a balance.
/// </summary>
public sealed class RecurringTransaction
{
    public Guid Id { get; private set; }

    public required Guid AccountId { get; set; }

    /// <summary>In the minor unit of <see cref="Currency"/> (ADR 0003), negative for an expense.</summary>
    public required long Amount { get; set; }

    /// <summary>ISO 4217 code. The database only accepts the Account's currency.</summary>
    public required string Currency { get; init; }

    public required string Title { get; set; }

    /// <summary>
    /// Who is paid or who pays, if the User has entered it. Naming one keeps it alive (ADR 0019). Only <see cref="Payees"/>
    /// finds or creates one. Change it with <see cref="ChangePayee"/>.
    /// </summary>
    public Payee? Payee { get; set; }

    public Guid? PayeeId { get; private set; }

    /// <summary>
    /// The Workspace of the payee, or <c>null</c> without one. The database only accepts the Account's Workspace.
    /// </summary>
    public Guid? PayeeWorkspaceId { get; private set; }

    /// <summary>
    /// The Account that the other sides are added to if it creates transfers, otherwise <c>null</c>. The database only accepts
    /// a different one in the same Workspace with the same currency, and only without a payee. Change it with
    /// <see cref="ChangeOtherAccount"/>.
    /// </summary>
    public Guid? OtherAccountId { get; private set; }

    /// <summary>
    /// The Workspace of the other Account, or <c>null</c> without one. The database only accepts the Account's Workspace.
    /// </summary>
    public Guid? OtherAccountWorkspaceId { get; private set; }

    public string? Description { get; set; }

    /// <summary>It repeats every this many <see cref="IntervalUnit"/>.</summary>
    public required int IntervalCount { get; set; }

    public required IntervalUnit IntervalUnit { get; set; }

    /// <summary>The first day that hasn't been handled yet.</summary>
    public required DateOnly NextDate { get; set; }

    /// <summary>
    /// The day of the month that the User chose, from 1 to 31. <see cref="NextDate"/> is earlier in a month that doesn't
    /// have it, and returns to it afterwards.
    /// </summary>
    public required int OriginalDay { get; set; }

    /// <summary>
    /// The last day it created a transaction on, or <c>null</c> if there is none. It stays when that transaction is moved or
    /// deleted, so that no day is handled twice.
    /// </summary>
    public DateOnly? LastHandledDate { get; private set; }

    /// <summary>The last day it can create a transaction on, or <c>null</c> if it goes on.</summary>
    public DateOnly? EndDate { get; set; }

    /// <summary>
    /// IANA name of the time zone that applied to the User when they created it. It decides when a day begins and never
    /// changes.
    /// </summary>
    public required string TimeZone { get; init; }

    /// <summary>
    /// Changes with every change to the row, also when the next date moves on, so that a request based on an older state can
    /// be rejected (ADR 0016). PostgreSQL's <c>xmin</c>, so nothing has to set it.
    /// </summary>
    public uint Version { get; private set; }

    /// <summary>Whether it creates nothing any more, unless its dates are changed.</summary>
    public bool IsEnded => NextDate > EndDate;

    public void ChangePayee(Payee? payee)
    {
        Payee = payee;
        // EF Core wouldn't empty the Workspace, because it also belongs to the foreign key to the Account.
        (PayeeId, PayeeWorkspaceId) = (payee?.Id, payee?.WorkspaceId);
    }

    /// <param name="other">An Account that follows the rules in <see cref="OtherAccountInput"/>, or <c>null</c> for none.</param>
    public void ChangeOtherAccount(Account? other) =>
        (OtherAccountId, OtherAccountWorkspaceId) = (other?.Id, other?.WorkspaceId);

    /// <summary>Marks <see cref="NextDate"/> as handled and goes to the one after it.</summary>
    public void MoveOn()
    {
        LastHandledDate = NextDate;
        GoToFollowingDate();
    }

    /// <summary>Makes a day that the User has chosen the next date, which also sets the day that later dates follow.</summary>
    public void StartAnewOn(DateOnly date)
    {
        NextDate = date;
        OriginalDay = date.Day;
    }

    /// <summary>
    /// Makes a date of the schedule the next one, or the first one after it that hasn't been handled. Set the interval first.
    /// </summary>
    /// <param name="date">The date of the schedule.</param>
    /// <param name="originalDay">The day of the month that later dates return to.</param>
    public void ContinueFrom(DateOnly date, int originalDay)
    {
        NextDate = date;
        OriginalDay = originalDay;

        while (NextDate <= LastHandledDate)
        {
            GoToFollowingDate();
        }
    }

    private void GoToFollowingDate()
    {
        var following = IntervalUnit switch
        {
            IntervalUnit.Weeks => NextDate.AddDays(7 * IntervalCount),
            IntervalUnit.Months => InMonthsOnOriginalDay(IntervalCount),
            IntervalUnit.Years => InMonthsOnOriginalDay(12 * IntervalCount),
            _ => throw new InvalidOperationException($"Unknown interval unit {IntervalUnit}."),
        };
        // Only possible if the interval was changed in the database. The callers' loops would never end.
        if (following <= NextDate)
        {
            throw new InvalidOperationException($"An interval of {IntervalCount} {IntervalUnit} doesn't lead to a later date.");
        }

        NextDate = following;
        if (IntervalUnit is IntervalUnit.Weeks)
        {
            // For when the User changes the interval to months or years later.
            OriginalDay = NextDate.Day;
        }
    }

    private DateOnly InMonthsOnOriginalDay(int months)
    {
        var month = NextDate.AddMonths(months);
        return new DateOnly(month.Year, month.Month, Math.Min(OriginalDay, DateTime.DaysInMonth(month.Year, month.Month)));
    }
}
