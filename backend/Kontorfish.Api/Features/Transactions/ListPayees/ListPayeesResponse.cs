using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.ListPayees;

/// <param name="Payees">The Workspace's payees, most recently used first, then those that only recurring transactions name.</param>
public sealed record ListPayeesResponse(IReadOnlyList<NamedPayee> Payees);
