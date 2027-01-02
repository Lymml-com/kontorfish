# Kontorfish

Kontorfish is a self-hostable app for getting your personal finances in order. These are the terms its code, issues and docs use, each with the name that the German user interface gives it.

## Language

**User**:
A person who can sign in to a Kontorfish instance.
_German_: Benutzer\
_Avoid_: User account, account, member

**Admin**:
A User who manages the instance's Users. Being an Admin gives no access to other Users' Workspaces.
_German_: Admin\
_Avoid_: Owner, superuser

**Workspace**:
A separate set of finances, such as personal or business. A User can have several, and several Users can share one.
_German_: Bereich\
_Avoid_: Account, profile, household

**Account**:
Anything with a balance of its own in one currency, such as a checking account, a credit card or cash. A card that spends directly from another Account, such as a debit card, is not an Account. Every Account belongs to exactly one Workspace, and no two in it have the same name.
_German_: Konto\
_Avoid_: Identity, wallet

**Transaction**:
A change to an Account's balance on a given day, such as a purchase or a salary. Every transaction belongs to exactly one Account.
_German_: Transaktion\
_Avoid_: Booking, entry, Buchung, Umsatz

**Expense**:
A transaction that lowers an Account's Balance. The opening transaction and either side of a transfer are never one.
_German_: Ausgabe\
_Avoid_: Debit, payment, spending

**Income**:
A transaction that raises an Account's Balance, including a refund. The opening transaction and either side of a transfer are never one.
_German_: Einnahme\
_Avoid_: Credit, deposit, revenue

**Difference**:
Income minus expenses over the same transactions. It is negative if more was spent than came in, and a refund brings it closer to zero.
_German_: Differenz\
_Avoid_: Net, total, saldo, Bilanz

**Period**:
The days that a view covers, including the first and the last one, such as a month or the last 30 days. It only chooses among what has happened: upcoming transactions are shown whatever the period.
_German_: Zeitraum\
_Avoid_: Timeframe, time range, interval, Zeitspanne

**Transfer**:
Two linked transactions that move money from one Account to another in the same Workspace. The money stays within the Workspace, so a transfer is neither an expense nor income.
_German_: Umbuchung\
_Avoid_: Internal payment, rebooking, Überweisung

**Payee**:
The other party of an expense or income: the person or organisation outside the Workspace that the money goes to or comes from, such as a shop or an employer. A payee exists only while a transaction or a recurring transaction names it. A transfer has another Account instead.
_German_: Zahlungspartner\
_Avoid_: Counterparty, recipient, merchant, contact, Empfänger, Auftraggeber

**Unknown payee**:
Stands for the missing payee of every expense and income that names none. It is shown like a payee, but it isn't one: nobody can rename, merge or pick it. Transfers and opening transactions never have an unknown payee, because they can't have a payee at all.
_German_: Unbekannter Zahlungspartner\
_Avoid_: No payee, default payee, nobody

**Merge**:
To combine two payees into one that the User keeps. Everything that named the other one names the kept one afterwards, and the other one disappears.
_German_: zusammenführen\
_Avoid_: Combine, join, verschmelzen

**Opening transaction**:
The transaction that brings an Account to its starting balance: what it held at the start of the day the User began tracking it. An Account that started at zero has none.
_German_: Anfangsbestand\
_Avoid_: Initial transaction, first transaction

**Upcoming**:
Said of a transaction dated after today. It starts to count towards the Balance on its day.
_German_: anstehend\
_Avoid_: Planned, scheduled, pending, future

**Recurring transaction**:
A rule that adds the same expense, income or transfer at regular intervals, such as rent, a salary or a monthly amount to savings. It is not itself a transaction and doesn't count towards any balance; each transaction it creates is an ordinary one, created on its day.
_German_: Wiederkehrende Transaktion\
_Avoid_: Recurring payment, recurring transfer, standing order, subscription, Dauerauftrag

**Balance**:
What an Account holds or owes today: the sum of its transactions up to and including today. Amounts owed are negative.
_German_: Kontostand\
_Avoid_: Current balance, saldo

**Projected balance**:
What an Account will hold or owe once all its upcoming transactions count: the sum of all its transactions.
_German_: Voraussichtlicher Kontostand\
_Avoid_: Future balance, forecast, available balance

**Archived**:
Said of an Account its User has put away: it is no longer among the Accounts in use, but it keeps its data and can be restored.
_German_: archiviert\
_Avoid_: Deleted, closed, inactive

**Preferences**:
How Kontorfish works for one User: the language, the formats of numbers, currencies, dates and times, the first day of the week, and the time zone. They never change what other members have entered or how it is shown to them.
_German_: Einstellungen\
_Avoid_: Settings, locale, profile
