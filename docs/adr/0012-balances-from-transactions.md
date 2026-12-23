# 12. Balances come from transactions

- Status: accepted
- Date: 2026-12-20

## Context
Every Account shows a balance. Users start tracking an Account that already holds money or debt and don't enter its full history, so the balance needs a starting point. It can also be stored or calculated, and a stored balance can drift from the transactions it stands for.

## Decision
- **The transactions are the only source of truth.** An Account's balance is the sum of its transactions up to and including today and is calculated when it is read.
- **A transaction dated after today is upcoming.** It counts towards the balance from its day on, without a confirmation. The **projected balance** is the sum of all transactions, including upcoming ones. It is calculated in the same place and shown only if there is something upcoming.
- **"Today" belongs to the User.** The server works it out from its own clock and the time zone in the request, which is the one that applies to the User (ADR 0013).
- **A starting balance is a transaction too**, the opening transaction. It is stored like any other and marked by its type. An Account has at most one, and none if it started at zero.
- The opening transaction holds the balance at the **start** of its day, so other transactions on the same day count on top, as on a bank statement.
- **A transaction's date is a calendar day** without a time or time zone, as on a bank statement, and is never converted. Balances and sorting use it.
- **When a transaction was entered is stored separately**: the moment in UTC, from the server's clock, and the IANA name of the time zone that decided which day it was: the one the User has chosen in their Preferences, otherwise their device's (ADR 0013). If the two differ, the device's isn't stored. For an opening transaction created with its Account, the server works out the date from the moment and this time zone; one added or corrected later gets the date the User enters, which can't be after today. Choosing another time zone later changes no existing transaction, and editing a transaction changes neither its moment nor its time zone. Other points in time are stored in UTC too, and only the display converts them.
- Amounts that the User owes are negative for every type of Account, so balances and totals are plain sums within one currency (ADR 0003).

## Considered options
- **Starting balance as a field on the Account**: keeps it out of the list of transactions, but every balance then has two sources, and correcting it needs its own rules.
- **Opening transaction without a mark**: simpler, but reports would count it as income or spending.
- **Stored balance, updated with every transaction**: faster to read, but it drifts after a bug or a manual change to the database, and nothing shows which number is right.

- **Only a moment in UTC, converted for display**: a transaction would change its day with the reader's time zone, and bank statements often give only a day.
- **A UTC offset instead of the time zone's name**: doesn't name the time zone, and is right only for that moment, not after a change to or from daylight saving time.

- **Balance with all transactions, including upcoming ones**: one number less, but it wouldn't match what the User has now, or their bank statement.

## Consequences
- Balances change at midnight without anything being saved. A page that stays open shows this the next time it loads, and two members of a Workspace in different time zones can see different balances around midnight.
- Reports on income and spending must leave out opening transactions.
- A transaction can later be shown in the local time of the time zone that decided its day.
- If that time zone isn't where the User is, because the device is set up wrongly or the chosen one is kept while travelling, the opening transaction's date can be off by a day. The stored time zone shows why.
- A starting balance is corrected by editing its transaction, not the Account.
- If adding up becomes too slow, a stored balance can be added as a cache. It must be possible to rebuild it from the transactions, which win if the two differ.
