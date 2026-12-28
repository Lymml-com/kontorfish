using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>The payee that a request names: an existing one by its ID or, without one, by a name that may be new.</summary>
public sealed record PayeeReference(Guid? Id, string? Name)
{
    /// <param name="id">The ID, if there is one.</param>
    /// <param name="name">The name as <see cref="TransactionTexts"/> reads it: without surrounding spaces, or <c>null</c>.</param>
    /// <returns><c>null</c> if there is neither, which means that there is no payee.</returns>
    public static PayeeReference? From(Guid? id, string? name) => id is null && name is null ? null : new(id, name);
}

/// <summary>
/// The rules for naming a payee in a request (ADR 0021), which has to call the fields <c>payeeId</c> and <c>payeeName</c>. For
/// the length of the name, see <see cref="TransactionTexts"/>.
/// </summary>
public static class PayeeInput
{
    public const string IdField = "#/payeeId";
    public const string NameField = "#/payeeName";

    /// <summary>
    /// The payee doesn't exist or is in another Workspace. The answer is the same for both, so that nobody learns that it
    /// exists.
    /// </summary>
    public static InputError Unknown { get; } = new(IdField, "payee.unknown", "There is no such payee.");

    /// <summary>Finds what is there besides the one way to name the other side. A blank name is as good as none.</summary>
    /// <param name="payeeId">The ID of an existing payee.</param>
    /// <param name="payeeName">A payee's name.</param>
    /// <param name="otherAccountId">The Account that was picked instead of a payee.</param>
    /// <param name="nameField">Where errors about the name point to.</param>
    public static IEnumerable<InputError> CheckOnlyOne(
        Guid? payeeId, string? payeeName, Guid? otherAccountId, string nameField = NameField)
    {
        var hasName = !string.IsNullOrWhiteSpace(payeeName);
        if (payeeId is not null && hasName)
        {
            yield return new InputError(nameField, "payee.idAndName", "Send either the payee's ID or its name, not both.");
        }

        if (otherAccountId is not null && (payeeId is not null || hasName))
        {
            yield return new InputError(
                payeeId is null ? nameField : IdField,
                "payee.withOtherAccount",
                "A transaction has either a payee or another Account, not both.");
        }
    }
}
