using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Payees.ListPayeesWithMentions;

/// <param name="Payees">All payees of the Workspace, in no particular order.</param>
public sealed record ListPayeesWithMentionsResponse(IReadOnlyList<PayeeWithMentions> Payees);

/// <param name="Id">The payee's ID.</param>
/// <param name="Name">The payee's name, unique in the Workspace.</param>
/// <param name="TransactionCount">How many transactions name it, including upcoming ones.</param>
/// <param name="RecurringTransactionCount">How many recurring transactions name it, including ended ones.</param>
public sealed record PayeeWithMentions(
    Guid Id,
    string Name,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int TransactionCount,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int RecurringTransactionCount);
