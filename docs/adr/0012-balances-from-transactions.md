# 12. Balances come from transactions

- Status: accepted
- Date: 2026-12-20

## Context
Every Account shows a balance. Users start tracking an Account that already holds money or debt and don't enter its full history, so the balance needs a starting point. It can also be stored or calculated, and a stored balance can drift from the transactions it stands for.

## Decision
- **The transactions are the only source of truth.** An Account's balance is the sum of its transactions and is calculated when it is read.
- **A starting balance is a transaction too**, the opening transaction. It is stored like any other and marked by its type. An Account has at most one, and none if it started at zero.
- The opening transaction holds the balance at the **start** of its day, so other transactions on the same day count on top, as on a bank statement.
- Amounts that the User owes are negative for every type of Account, so balances and totals are plain sums within one currency (ADR 0003).

## Considered options
- **Starting balance as a field on the Account**: keeps it out of the list of transactions, but every balance then has two sources, and correcting it needs its own rules.
- **Opening transaction without a mark**: simpler, but reports would count it as income or spending.
- **Stored balance, updated with every transaction**: faster to read, but it drifts after a bug or a manual change to the database, and nothing shows which number is right.

## Consequences
- Reports on income and spending must leave out opening transactions.
- A starting balance is corrected by editing its transaction, not the Account.
- If adding up becomes too slow, a stored balance can be added as a cache. It must be possible to rebuild it from the transactions, which win if the two differ.
