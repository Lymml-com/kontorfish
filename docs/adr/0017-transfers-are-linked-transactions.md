# 17. A transfer is two linked transactions

- Status: accepted, amended by [ADR 0018](0018-payees-exist-through-transactions.md) and [ADR 0019](0019-recurring-transactions-can-make-transfers.md)
- Date: 2026-12-27

## Context
Users move money between their own Accounts, for example to savings or to pay a credit card bill. Until now that takes an expense in one Account and income in the other, which nothing connects and which reports would count as spending and earning. Balances are sums of transactions, and every transaction belongs to exactly one Account (ADR 0012).

## Decision
- **Every transaction has at most one other side**: where its money goes to or comes from. It is either a payee outside the Workspace or another Account in it, never both.
- **If the other side is an Account, the transaction is one half of a transfer.** The other half is an ordinary transaction in that Account, and the two are linked. Neither is an expense or income.
- **A transfer links exactly two transactions**, in different Accounts of the same Workspace and with exactly opposite amounts. A fee is an expense of its own. An opening transaction can't be part of a transfer.
- **The two sides share only the amount.** Each has its own date, title and description, because banks can book them on different days. While only one side counts, the total leaves out the money in transit.
- **The User picks the Account where they would enter the payee**, and Kontorfish creates the other side. Only picking an Account makes a transfer; typing its name doesn't.
- **Both sides live and die together.** Deleting one deletes both, and replacing the Account with a payee, or with nothing, deletes the other side. Both need a confirmation. Picking a different Account moves the other side there.
- **The first change wins for the transfer as a whole** (ADR 0016): an edit or deletion is rejected if either side has changed since it was read.
- If a recurring transaction changes the amount of a transaction it has created, the other side changes too.

## Considered options
- **One record with two Accounts**: can't get out of step, but balances and lists would have to read a second kind of record, and it has only one date.
- **External Accounts for shops and employers**, as in double-entry bookkeeping: every transaction would be a transfer, but every purchase would need a second transaction, and these Accounts would have to be kept out of lists and totals.
- **Keep the other side as an expense or income when the link is removed**: loses nothing, but leaves a transaction in an Account that the User isn't looking at.

## Consequences
- Balances need no change. Reports on income and spending must leave out transfers, as they leave out opening transactions.
- Kontorfish can't link two transactions that both exist already. A User who has entered a pair by hand picks the Account on one and deletes the other. Detecting likely transfers and offering to link them can be added later.
- Payees are still plain text. They can become records of their own later, so that a User can see everything sent to and received from one.
- With a second currency, the two amounts can differ, so the rule about opposite amounts has to be revised then (ADR 0003).
