using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Payees.ListMoreUnknownPayeeTransactions;

/// <param name="Transactions">
/// Up to 50 transactions that come right after the previous part, in the same order. Transactions added before that
/// position since the first part are left out, so that none is listed twice.
/// </param>
/// <param name="More">Where the next part starts, or <c>null</c> if this is the last one.</param>
public sealed record ListMoreUnknownPayeeTransactionsResponse(IReadOnlyList<PayeeTransaction> Transactions, string? More);
