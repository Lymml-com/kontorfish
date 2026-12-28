using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Features.Payees.RenamePayee;

/// <summary>The rules for the new name of a payee.</summary>
public static class NewName
{
    /// <summary>Trims the name, or says why it is rejected.</summary>
    public static bool TryParse(
        string? input, [NotNullWhen(true)] out string? name, [NotNullWhen(false)] out InputError? error)
    {
        name = input?.Trim();
        error = name switch
        {
            null or "" => new InputError("#/name", "name.missing", "The name is missing."),
            { Length: > TransactionInput.MaxPayeeLength } => new InputError(
                "#/name",
                "name.tooLong",
                new Dictionary<string, object> { ["max"] = TransactionInput.MaxPayeeLength },
                $"The name can have at most {TransactionInput.MaxPayeeLength} characters."),
            _ => null,
        };
        return error is null;
    }

    /// <summary>Another payee in the Workspace has the name. Its ID and spelling let a client offer to merge the two.</summary>
    public static InputError TakenBy(Payee payee) => new(
        "#/name",
        "name.takenByPayee",
        new Dictionary<string, object> { ["id"] = payee.Id, ["name"] = payee.Name },
        "Another payee in the Workspace already has this name.");
}
