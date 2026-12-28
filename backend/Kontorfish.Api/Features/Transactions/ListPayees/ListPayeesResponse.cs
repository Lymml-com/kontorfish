namespace Kontorfish.Api.Features.Transactions.ListPayees;

/// <param name="Names">The names of the Workspace's payees, most recently used first, then those that only recurring transactions name.</param>
public sealed record ListPayeesResponse(IReadOnlyList<string> Names);
