using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.ListAccounts;

/// <param name="Accounts">Sorted by name, regardless of case.</param>
public sealed record ListAccountsResponse(IReadOnlyList<ListedAccount> Accounts);

public sealed record ListedAccount(Guid Id, string Name, AccountType Type, string Currency);
