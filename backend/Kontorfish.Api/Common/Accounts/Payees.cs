using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// The only place that finds, creates and deletes payees (ADR 0018). Whoever adds or removes a mention of one holds the lock
/// on the Workspace's payees until the database transaction ends. So no one can delete a payee that someone else is about to
/// use, and the same new name is never created twice.
/// </summary>
/// <remarks>
/// Take the lock after every other one: first the recurring transaction, then the transactions, then the payees. Whoever
/// waits for a transaction while holding this lock could block someone who has that transaction and waits for the payees.
/// </remarks>
public static class Payees
{
    /// <summary>Compares the way the database works out <see cref="Payee.NormalizedName"/>.</summary>
    private const string FindByName =
        $$"""
        SELECT * FROM "Payees"
        WHERE "WorkspaceId" = {0} AND "NormalizedName" = lower({1} COLLATE "{{Payee.NameCollation}}")
        """;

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

    /// <summary>
    /// The payee with this name, ignoring case, in the Workspace of an Account, or a new one, which is saved at once. Takes the
    /// lock on the Workspace's payees. Commit it together with a transaction that names it.
    /// </summary>
    /// <param name="db">Has to be in a database transaction. Saves everything it tracks.</param>
    /// <param name="accountId">The Account of the transaction.</param>
    /// <param name="name">The name as <see cref="TransactionTexts"/> reads it, without surrounding spaces.</param>
    /// <param name="cancellationToken">Cancels waiting and saving.</param>
    public static async Task<Payee> FindOrCreatePayeeAsync(
        this KontorfishDbContext db, Guid accountId, string name, CancellationToken cancellationToken)
    {
        var workspaceId = await db.Accounts
            .Where(account => account.Id == accountId)
            .Select(account => account.WorkspaceId)
            .SingleAsync(cancellationToken);
        // A statement of its own, so that the next one sees what was committed while this one waited.
        await db.LockPayeesAsync([workspaceId], cancellationToken);
        if (await db.Payees.FromSqlRaw(FindByName, workspaceId, name).SingleOrDefaultAsync(cancellationToken) is { } existing)
        {
            return existing;
        }

        var created = new Payee { WorkspaceId = workspaceId, Name = name };
        db.Payees.Add(created);
        await db.SaveChangesAsync(cancellationToken);
        return created;
    }

    /// <summary>
    /// Deletes those of these payees that no transaction names any more. The caller holds the lock on their Workspace's
    /// payees and has saved what removes the mentions.
    /// </summary>
    public static Task DeleteUnusedPayeesAsync(
        this KontorfishDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken) =>
        db.Payees
            .Where(payee => ids.Contains(payee.Id) && !db.Transactions.Any(transaction => transaction.PayeeId == payee.Id))
            .ExecuteDeleteAsync(cancellationToken);
}
