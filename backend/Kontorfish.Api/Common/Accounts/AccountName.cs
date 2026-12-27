using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>The rules for an Account's name, the same for creating and editing one.</summary>
public static class AccountName
{
    public const int MaxLength = 100;

    /// <summary>Another Account in the Workspace has the name.</summary>
    public static InputError Taken { get; } =
        new("#/name", "name.taken", "Another Account in the Workspace already has this name.");

    /// <summary>Trims the name, or says why it is rejected. The request has to call the field <c>name</c>.</summary>
    public static bool TryParse(
        string? input, [NotNullWhen(true)] out string? name, [NotNullWhen(false)] out InputError? error)
    {
        name = input?.Trim();
        error = name switch
        {
            null or "" => new InputError("#/name", "name.missing", "The name is missing."),
            { Length: > MaxLength } => new InputError(
                "#/name",
                "name.tooLong",
                new Dictionary<string, object> { ["max"] = MaxLength },
                $"The name can have at most {MaxLength} characters."),
            _ => null,
        };
        return error is null;
    }

    /// <summary>
    /// Whether an Account in the Workspace has the name. An overlapping request can still take it before this one saves, so
    /// also handle <see cref="IsNameTakenViolation"/>.
    /// </summary>
    /// <param name="exceptFor">The Account that is being edited, which can keep its name.</param>
    public static Task<bool> IsAccountNameTakenAsync(
        this KontorfishDbContext db, Guid workspaceId, string name, CancellationToken cancellationToken, Guid? exceptFor = null) =>
        db.Accounts.AnyAsync(
            account => account.WorkspaceId == workspaceId
                && account.Id != exceptFor
                && SameName.KeyOf(account.Name) == SameName.KeyOf(name),
            cancellationToken);

    /// <summary>Whether saving failed because another Account has the name.</summary>
    public static bool IsNameTakenViolation(PostgresException? exception) => exception is
    {
        SqlState: PostgresErrorCodes.UniqueViolation,
        ConstraintName: KontorfishDbContext.UniqueAccountNameIndex,
    };
}
