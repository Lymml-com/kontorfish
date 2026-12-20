# 12. Balances come from transactions

- Status: accepted
- Date: 2026-12-20

## Context
Every Account shows a balance. Users start tracking an Account that already holds money or debt and don't enter its full history, so the balance needs a starting point. It can also be stored or calculated, and a stored balance can drift from the transactions it stands for.

## Decision
- **The transactions are the only source of truth.** An Account's balance is the sum of its transactions and is calculated when it is read.
- **A starting balance is a transaction too**, the opening transaction. It is stored like any other and marked by its type. An Account has at most one, and none if it started at zero.
- The opening transaction holds the balance at the **start** of its day, so other transactions on the same day count on top, as on a bank statement.
- **A transaction's date is a calendar day** without a time or time zone, as on a bank statement, and is never converted. Balances and sorting use it.
- **When a transaction was entered is stored separately**: the moment in UTC, from the server's clock, and the IANA name of the time zone the User was in. For an opening transaction, the server works out the date from these two. Other points in time are stored in UTC too, and only the display converts them.
- Amounts that the User owes are negative for every type of Account, so balances and totals are plain sums within one currency (ADR 0003).

## Considered options
- **Starting balance as a field on the Account**: keeps it out of the list of transactions, but every balance then has two sources, and correcting it needs its own rules.
- **Opening transaction without a mark**: simpler, but reports would count it as income or spending.
- **Stored balance, updated with every transaction**: faster to read, but it drifts after a bug or a manual change to the database, and nothing shows which number is right.

- **Only a moment in UTC, converted for display**: a transaction would change its day with the reader's time zone, and bank statements often give only a day.
- **A UTC offset instead of the time zone's name**: doesn't say where the User was, and is right only for that moment, not after a change to or from daylight saving time.

## Consequences
- Reports on income and spending must leave out opening transactions.
- A transaction can later be shown in the local time where it was entered.
- The time zone is the one the User's device is set to. If that is wrong, the opening transaction's date can be off by a day, and the stored time zone shows why.
- A starting balance is corrected by editing its transaction, not the Account.
- If adding up becomes too slow, a stored balance can be added as a cache. It must be possible to rebuild it from the transactions, which win if the two differ.
