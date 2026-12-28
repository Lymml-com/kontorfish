# 15. Recurring transactions create ordinary ones on their day

- Status: accepted, amended by [ADR 0019](0019-recurring-transactions-can-make-transfers.md)
- Date: 2026-12-24
- Amends: [ADR 0005](0005-code-structure.md) (the worker is a backend project of its own), [ADR 0006](0006-aspire-for-development-and-integration-tests.md) (the AppHost and the integration tests also run the worker)

## Context
Rent, salaries and subscriptions repeat, and Users shouldn't have to enter them each time. Balances are sums of transactions (ADR 0012), so whatever repeats has to fit into that. It also has to happen without anyone opening Kontorfish, which has no background processing yet.

## Decision
- **A recurring transaction is a rule, not a transaction.** It never counts towards a balance. It creates ordinary transactions, and each of them is linked to it.
- **A transaction is created on its day, not ahead.** Upcoming transactions, and with them the projected balance, stay for what a User has entered, such as a payment that the bank already shows with a future date.
- **A background worker creates what is due**, as its own process in the same image (ADR 0004). After downtime it adds everything it missed, each with the date it was due. If a rule is due on the day it is saved, the transaction is created with it.
- **Each date of a rule is handled once**, also with several replicas. Deleting a created transaction doesn't bring it back.
- **The rule stores a time zone**, the one that applied to the User who created it (ADR 0013). It decides when a day begins for the rule, whoever looks at the Workspace.
- **A rule repeats every N weeks, months or years**, with an optional end date. A day that a month doesn't have becomes the last day of that month, without moving later dates. The first date, and a next date changed later, can't be before today or on a date already handled.
- **Changing a rule can also change the past.** If it has created transactions and its amount, title, payee or description changes, the User chooses between future transactions only and all of them. "All" sets the changed fields on every linked transaction, including those corrected by hand. Changes to the schedule or the Account only affect future ones.
- Changing a created transaction never changes its rule. Deleting a rule keeps its transactions, without the link.

## Considered options
- **Create transactions ahead**, for example for one month: the projected balance would include rent and salaries, but would mix what the bank has announced with what a rule expects. A forecast can read the rules instead.
- **Create what is due when balances are read**: needs no worker, but reading would write, and every new report or export would have to remember it.
- **Calculate them from the rule without storing them**: balances would have a second source, and a single one couldn't be corrected or deleted.
- **Keep fields corrected by hand when changing all**: safer, but harder to explain. It can be added later.

## Consequences
- The projected balance doesn't include recurring transactions that aren't due yet.
- Changing all transactions can overwrite corrections and changes past balances, so the dialog has to say so.
- If a User enters a transaction before its day because the bank already shows it, the rule still creates its own. The User has to delete one of them.
- The image gets a third long-running process, which the health check has to cover.
