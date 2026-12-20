using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.ListAccounts;

/// <param name="Accounts">Sorted by name, regardless of case.</param>
public sealed record ListAccountsResponse(IReadOnlyList<ListedAccount> Accounts);

/// <summary>An Account with its balance, the sum of its transactions in the minor unit of its currency.</summary>
public sealed record ListedAccount(
    Guid Id,
    string Name,
    AccountType Type,
    string Currency,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Balance);
