using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// The texts of an expense or income, with the title and payee trimmed and <c>null</c> for what was left blank. A
/// recurring transaction has the same ones, because it passes them on to the transactions it creates.
/// </summary>
public sealed record TransactionTexts(string Title, string? Payee, string? Description)
{
    /// <summary>Reads the texts and says everything that is wrong with them. Use them only if there are no errors.</summary>
    /// <param name="title">The title.</param>
    /// <param name="payee">The name of the payee, if it is named by one.</param>
    /// <param name="description">The description.</param>
    /// <param name="errors">What is wrong.</param>
    /// <param name="payeeField">Where errors about the payee's name point to.</param>
    public static TransactionTexts Read(
        string? title,
        string? payee,
        string? description,
        out IReadOnlyList<InputError> errors,
        string payeeField = PayeeInput.NameField)
    {
        title = title?.Trim();
        payee = payee?.Trim();
        InputError?[] found =
        [
            string.IsNullOrEmpty(title)
                ? new InputError("#/title", "title.missing", "The title is missing.")
                : CheckLength(title, "#/title", "title", TransactionInput.MaxTitleLength),
            CheckLength(payee, payeeField, "payee", TransactionInput.MaxPayeeLength),
            CheckLength(description, "#/description", "description", TransactionInput.MaxDescriptionLength),
        ];
        errors = [.. found.OfType<InputError>()];
        return new TransactionTexts(
            title ?? "",
            string.IsNullOrEmpty(payee) ? null : payee,
            string.IsNullOrWhiteSpace(description) ? null : description);
    }

    private static InputError? CheckLength(string? text, string pointer, string field, int max) => text?.Length > max
        ? new InputError(
            pointer,
            $"{field}.tooLong",
            new Dictionary<string, object> { ["max"] = max },
            $"The {field} can have at most {max} characters.")
        : null;
}
