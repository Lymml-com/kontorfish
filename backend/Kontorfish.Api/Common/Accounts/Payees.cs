using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Query;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>Finds, creates and deletes payees (ADR 0018). The backend's README says what their lock is for.</summary>
/// <remarks>
/// Take the lock after every other one: first the recurring transaction, then the transactions, then the payees. Otherwise,
/// two requests can block each other.
/// </remarks>
public static class Payees
{
    /// <summary>
    /// Keeps everyone else from adding or removing mentions of these Workspaces' payees until the current database
    /// transaction ends. Always locks the Workspaces in the same order.
    /// </summary>
    public static Task LockPayeesAsync(
        this KontorfishDbContext db, IReadOnlyCollection<Guid> workspaceIds, CancellationToken cancellationToken) =>
        // Not FOR UPDATE, which would also hold up whoever adds an Account to the Workspace.
        db.Database.ExecuteSqlAsync(
            $"""SELECT 1 FROM "Workspaces" WHERE "Id" = ANY ({workspaceIds.ToArray()}) ORDER BY "Id" FOR NO KEY UPDATE""",
            cancellationToken);

    /// <summary>Like <see cref="LockPayeesAsync"/> for the Workspace of an Account, whose ID it returns.</summary>
    public static async Task<Guid> LockPayeesOfAccountAsync(
        this KontorfishDbContext db, Guid accountId, CancellationToken cancellationToken)
    {
        var workspaceId = await db.Accounts
            .Where(account => account.Id == accountId)
            .Select(account => account.WorkspaceId)
            .SingleAsync(cancellationToken);
        await db.LockPayeesAsync([workspaceId], cancellationToken);
        return workspaceId;
    }

    /// <summary>
    /// The payee that a request names, in the Workspace of an Account. Like <see cref="FindOrCreatePayeeAsync"/>, takes the lock
    /// on the Workspace's payees and may save a new one. One that is found can't disappear until the database transaction ends.
    /// </summary>
    /// <returns>
    /// <c>null</c> without a reference, but also if there is no payee with its ID in the Workspace. Then reject the request with
    /// <see cref="PayeeInput.Unknown"/>.
    /// </returns>
    public static async Task<Payee?> ResolvePayeeAsync(
        this KontorfishDbContext db, Guid accountId, PayeeReference? reference, CancellationToken cancellationToken)
    {
        if (reference?.Id is not { } id)
        {
            return await db.FindOrCreatePayeeAsync(accountId, reference?.Name, cancellationToken);
        }

        // A statement of its own, so that the next one sees what was committed while this one waited.
        var workspaceId = await db.LockPayeesOfAccountAsync(accountId, cancellationToken);
        return await db.Payees.SingleOrDefaultAsync(
            payee => payee.Id == id && payee.WorkspaceId == workspaceId, cancellationToken);
    }

    /// <summary>
    /// The payee with this name, ignoring case, in the Workspace of an Account, or a new one, which is saved at once. Takes the
    /// lock on the Workspace's payees. Commit it together with what names it. Without a name, there is no payee,
    /// and it does nothing.
    /// </summary>
    /// <param name="db">Has to be in a database transaction. Saves everything it tracks.</param>
    /// <param name="accountId">The Account of the transaction or recurring transaction.</param>
    /// <param name="name">The name as <see cref="TransactionTexts"/> reads it: without surrounding spaces, or <c>null</c>.</param>
    /// <param name="cancellationToken">Cancels waiting and saving.</param>
    public static async Task<Payee?> FindOrCreatePayeeAsync(
        this KontorfishDbContext db, Guid accountId, string? name, CancellationToken cancellationToken)
    {
        if (name is null)
        {
            return null;
        }

        // A statement of its own, so that the next one sees what was committed while this one waited.
        var workspaceId = await db.LockPayeesOfAccountAsync(accountId, cancellationToken);
        if (await db.FindPayeeAsync(workspaceId, name, cancellationToken) is { } existing)
        {
            return existing;
        }

        var created = new Payee { WorkspaceId = workspaceId, Name = name };
        db.Payees.Add(created);
        await db.SaveChangesAsync(cancellationToken);
        return created;
    }

    /// <summary>
    /// The payee with this name in the Workspace, ignoring case and surrounding spaces. Hold the lock on its payees, or the
    /// answer can be out of date at once.
    /// </summary>
    public static Task<Payee?> FindPayeeAsync(
        this KontorfishDbContext db, Guid workspaceId, string name, CancellationToken cancellationToken) =>
        db.Payees.SingleOrDefaultAsync(
            payee => payee.WorkspaceId == workspaceId && SameName.KeyOf(payee.Name) == SameName.KeyOf(name),
            cancellationToken);

    /// <summary>
    /// Whether the name means this payee, ignoring case, or there is neither. Only the database decides that, so that it is
    /// the same as in <see cref="FindOrCreatePayeeAsync"/>.
    /// </summary>
    public static async Task<bool> IsNameOfAsync(
        this KontorfishDbContext db, Payee? payee, string? name, CancellationToken cancellationToken) =>
        name == payee?.Name
        || (payee is not null && name is not null && await db.Payees.AnyAsync(
            other => other.Id == payee.Id && SameName.KeyOf(other.Name) == SameName.KeyOf(name), cancellationToken));

    /// <summary>Sets both columns of the payee, or empties them without one.</summary>
    public static UpdateSettersBuilder<Transaction> SetPayee(this UpdateSettersBuilder<Transaction> update, Payee? payee)
    {
        var (id, workspaceId) = (payee?.Id, payee?.WorkspaceId);
        return update
            .SetProperty(transaction => transaction.PayeeId, id)
            .SetProperty(transaction => transaction.PayeeWorkspaceId, workspaceId);
    }

    /// <summary>
    /// Deletes those of these payees that no transaction and no recurring transaction names any more. The caller holds the lock
    /// on their Workspace's payees and has saved what removes the mentions.
    /// </summary>
    public static Task DeleteUnusedPayeesAsync(
        this KontorfishDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
        db.Payees
            .Where(payee => ids.Contains(payee.Id)
                && !db.Transactions.Any(transaction => transaction.PayeeId == payee.Id)
                && !db.RecurringTransactions.Any(recurring => recurring.PayeeId == payee.Id))
            .ExecuteDeleteAsync(cancellationToken);
}
