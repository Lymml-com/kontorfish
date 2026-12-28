# 19. Recurring transactions can make transfers

- Status: accepted
- Date: 2026-12-28
- Amends: [ADR 0015](0015-recurring-transactions.md) ("all" also changes the other side's texts), [ADR 0017](0017-transfers-are-linked-transactions.md) (a recurring transaction can create both sides), [ADR 0018](0018-payees-exist-through-transactions.md) (recurring transactions point to payees and keep them alive)

## Context
Money often moves between a User's own Accounts at regular intervals, such as a monthly amount to savings. A recurring transaction only creates an expense or income, so the User has to turn each one into a transfer by hand. It also keeps its payee as text, so it could bring back a payee's old name after that was renamed or merged ([#120](https://github.com/Lymml-com/kontorfish/issues/120)).

## Decision
- **A recurring transaction has at most one other side, like a transaction**: a payee or another Account in the same Workspace with the same currency. With an Account, it creates a transfer on each due day. It is still called a recurring transaction and belongs to one Account.
- **Both sides start with the date it was due**, and with the same title and description. A User can change them afterwards.
- **A recurring transaction points to its payee and keeps it alive.** A payee exists while a transaction or a recurring transaction names it, even one that hasn't created anything yet or has ended. Payees that no transaction names are suggested last.
- **Existing payee texts become payees, never Accounts**, even if an Account has the same name. Such a payee stays one until a User changes the field.
- **Its other side can change at any time. If an Account is involved, before or after, that affects only future transactions.** If the amount, title or description changes too, the User can still apply those to all.
- **"All" also changes the title and description of the other sides**, not only the amount. As before, it sets only the fields that the edit changes and overwrites what was corrected by hand.
- **Only the created side is linked to the recurring transaction.** The other side shows it through the transfer. If a User ends the transfer from the other side, the transaction that remains there no longer has anything to do with it.

## Considered options
- **Apply a new Account to all transactions too**: would add, move or delete transactions in another Account, possibly over years, and could duplicate what a User has entered there by hand. Single transactions can still be changed.
- **Turn a payee into the Account with the same name when upgrading**: is often what the User meant, but would start to change another balance without anyone noticing.
- **Let only transactions keep a payee alive**: needs no change to ADR 0018, but a new recurring transaction would have nothing to point to until it is first due.
- **Keep the other side's texts when changing all**, as until now: made sense while Users made these transfers by hand. Now a new title would leave the old one in the other Account.
- **A number of days between the two sides**: fits banks that book them on different days, but raises the same questions as more flexible schedules ([#88](https://github.com/Lymml-com/kontorfish/issues/88)).

## Consequences
- Deleting a recurring transaction, or changing its payee, can delete a payee.
- The dialog has to say that "all" overwrites texts in the other Account, and that a new Account applies only to future transactions.
- The form has to say that each due day also adds a transaction to the other Account.
- Two recurring transactions, one in each Account, can create the same transfer twice. Kontorfish doesn't notice that.
