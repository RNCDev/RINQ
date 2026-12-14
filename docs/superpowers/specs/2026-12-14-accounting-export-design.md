# Accounting export to QuickBooks: design

Date: 2026-12-14. Status: builder-checked, user questions answered; awaiting approval.

## Intent

The Wissahickon Skating Club keeps its books in QuickBooks Online (QBO). Money that
moves through RINQ (house-account charges and payments, public skating tickets) has to
reach those books without anyone re-typing it. The bookkeeper needs the transactions in
enough detail to analyse the club's money **on a cash basis and on a GAAP (accrual)
basis**.

The board is deciding whether RINQ can replace WSConnect, TeamSnap and wissskating.com.
This feature shows that RINQ closes the loop to the books: a board member logged in as
the club admin can pick a month, see what RINQ would post, and download files that QBO
imports.

## What QuickBooks allows (researched)

- QBO imports **journal entries** from a CSV (Settings › Import data › Journal entries).
  Accounts named in the file must already exist in the chart of accounts. Line accounts
  must be parent accounts: a sub-account name gives "Line Account invalid".
- A journal entry posts the same in cash and accrual reports. QBO's cash/accrual switch
  does not convert journal entries. So one journal cannot serve both bases through QBO's
  switch, and the export carries the cash view itself.
- QBO imports a **customer list** from CSV. A journal line to Accounts Receivable needs a
  customer name.

## Approaches considered

1. **A GAAP journal plus a detail file (chosen).** For a date range, RINQ gives you:
   - an accrual journal that QBO imports;
   - a detail file with one row per money event, each marked for which basis it counts
     toward.

   GAAP is the books' basis. The cash view comes from the detail file. QBO's own
   cash-basis reports won't be exact for RINQ's entries, and that is accepted.
2. **Two journals, cash and accrual, plus the detail file.** Rejected: importing both
   into the same company file doubles the books, and nothing in QBO stops that.
3. **Native QBO invoices, receipts and payments**, so QBO's own switch works. Rejected:
   payments can't be imported from a file as far as we know, so full detail would need a
   live QBO connection. The repo's vendor notes put that in a later phase.

The user picked 1.

## Goals

- For any date range, an admin downloads:
  - **journal.csv**: balanced journal entries in QBO's import format, accrual basis;
  - **transactions.csv**: one row per money event, enough to total revenue by category
    on either basis and to trace every number back to a RINQ record;
  - **customers.csv**: the customer names the journal uses, so QBO knows them before the
    journal is imported.
- An admin maps each RINQ revenue category, and each balance-sheet role, to a QBO account
  name. Defaults are filled in, and changes go in the change log.
- The page shows a summary before download:
  - the debits and credits, which must balance;
  - revenue by category on each basis;
  - counts of records left out and why.
- Every journal line traces to one RINQ record by its reference.

## Non-goals

- A live QBO connection (API sync, OAuth).
- Stripe fees, payouts and bank reconciliation. RINQ doesn't record fees.
- Sales tax. RINQ doesn't record tax. Pennsylvania and Philadelphia tax on snack bar
  sales stays the bookkeeper's job.
- Expenses, payroll, vendor bills.
- Editing or deleting entries after export.
- QBO classes and locations.

## Anti-goals: what would make this a failure even if it works

- Debits that don't equal credits in any entry. QBO rejects the file, or worse, imports
  a lopsided one.
- The same RINQ record posted twice when two exported ranges overlap, with no warning.
- A number on the summary that can't be traced to a RINQ record.
- Demo money presented as the club's real money. Demo rows are marked as demo in
  transactions.csv and on the page.

## How each money event posts (accrual journal)

**Decided by the user (2026-12-14):** membership, season-pass and program fees count as
income on the charge date. They are not deferred over the season. Only tickets are
deferred, from the sale date to the skate date.

Amounts are in dollars with two decimals. RINQ stores integer cents. Each RINQ event is
one balanced journal entry. Its Journal No is a stable reference built from the record:
- `C-<8 chars of charge id>` for a charge;
- `P-<…>` for a payment;
- `T-<ticket code>` for a ticket sale;
- `TR-<code>` for a ticket recognised as income;
- `TV-<code>` for a voided ticket.

| Event | Date | Debit | Credit | Name |
|---|---|---|---|---|
| Charge, status posted | occurred_at | Accounts Receivable | the category's income account | billing account name |
| Payment by card or ACH, succeeded | received_at | Stripe clearing | Accounts Receivable | billing account name |
| Payment by cash or check, succeeded | received_at | Undeposited Funds | Accounts Receivable | billing account name |
| Payment by account credit, succeeded | received_at | Customer credits (liability) | Accounts Receivable | billing account name |
| Ticket sold online before the skate date | order created_at | Stripe clearing | Deferred revenue: tickets | none |
| …that skate takes place | session start date | Deferred revenue: tickets | Public skating admission, and Skate rental for rental lines | none |
| Ticket sold on the skate date (online or door) | order created_at | Stripe clearing for online, Front desk cash for door | income accounts directly | none |
| Ticket voided | voided_at | the income account, or Deferred revenue if not yet recognised | the cash account it came in to | none |

Rules:
- **Order of dates.** The club's time zone, America/New_York, decides which date an
  event falls on. An event is in the range if its date is.
- **Ticket lines.** Admission, member and under-4 lines go to Public skating admission.
  Rental lines go to Skate rental. An order whose total is $0 (all members at 100%
  discount) has no journal lines but appears in transactions.csv.
- **Left out, and counted on the page:**
  - charges that are voided or pending;
  - payments that are pending, failed or refunded. RINQ keeps no refund date, so a
    refunded payment can't be dated.
- **Voided tickets.** A ticket voided after its skate was recognised reverses income on
  the void date. One voided before the skate reverses deferred revenue.

## Revenue categories (the mapping)

A charge's category comes from:
1. its offering's kind:
   - membership;
   - season_pass;
   - program_registration;
   - punch_card;
   - ticket;
   - guest_pass;
   - locker;
   - ice_contract;
   - product;
   - service.
2. Otherwise, its channel or description: "Snack bar" or "Pro shop".
3. Otherwise "Other charges".

Tickets add Public skating admission and Skate rental.

Balance-sheet roles:
- Accounts Receivable;
- Stripe clearing;
- Undeposited Funds;
- Front desk cash;
- Deferred revenue: tickets;
- Customer credits.

Each category and role maps to one QBO account name, stored per organization. Defaults
are flat names with no colons, because QBO needs parent accounts. Examples: "Membership
dues", "Program fees", "Snack bar sales", "Public skating admission", "Accounts
Receivable (A/R)", "Undeposited Funds". "Accounts Receivable (A/R)" and "Undeposited
Funds" match QBO's built-in names.

## The cash view (transactions.csv)

Each row has these columns:
- Date;
- Basis: `Accrual`, `Cash` or `Both`;
- Type: charge, payment, ticket sale, ticket recognised, ticket void;
- Ref (the Journal No);
- Customer;
- Category;
- QBO account;
- Amount;
- Method;
- Description;
- Session date;
- Demo: yes or no.

Rules:
- **Accrual revenue for a category** is the sum of rows marked Accrual or Both.
- **Cash revenue for a category** is the sum of rows marked Cash or Both.
- **House accounts:** a charge is Accrual on its date. A payment is split across
  categories as Cash rows, applied to that billing account's oldest unpaid charges first
  (first in, first out). Any part of a payment beyond what's owed goes to "Unapplied".
- **Tickets:** a same-day sale is Both. A sale ahead of the skate is a Cash row on the
  sale date and an Accrual row on the skate date. A void is the matching negative rows.

## Where it lives

- **Club › Accounting** (`/club/accounting`), linked from the Club page.
- **New permission `accounts.export`:** "Export to QuickBooks: download the club's
  journal and change how RINQ's money maps to QuickBooks accounts." Club admin holds it
  by default, and admins can grant it to others (a treasurer) on the Roles page.
- **The page has:**
  - a date range, defaulting to last month;
  - the summary;
  - three download links;
  - the mapping table, editable;
  - a list of earlier exports.
- **Downloads come from a route handler** that checks the permission. Each download is
  recorded as an export (who, range, when) in the change log. If the range overlaps an
  earlier export, the page says so before the links: "Nov 1–30 overlaps an export Jon
  made on Dec 2. Importing both into QuickBooks would post those entries twice."
- **CSV safety.** Cells that begin with `=`, `+`, `-` or `@` are prefixed with an
  apostrophe so spreadsheets don't treat them as formulas. Negative amounts are written
  as numbers, so this doesn't apply to amount columns.

## Demo

- **The seed gives the page something to show.** It already creates house-account
  charges and payments (Nov–Dec 2026, marked demo) and ticket sales (marked demo).
- **Reset** puts the mapping back to its defaults and clears the export history.
- **Labels.** The page says the money shown is demo data, the same way the Club page's
  house accounts card does.

## Checks

- `db:accounting:check` covers the posting rules, categories, cash allocation,
  balance, the time-zone date boundary, CSV escaping, overlap detection and reset.
- The smoke script gets an accounting section: permission gating, page content and
  downloads.

## Left to the builder

- The exact column headers of QBO's journal import file. Follow Intuit's sample
  template.
- The storage shape for the mapping and the export log.
- The CSV date format QBO accepts.
- The page layout, following the Club › Tickets page.

## Decided by the user after the builder check (2026-12-14)

- **Demo rows go into journal.csv, labelled.** Every demo entry's Journal No starts with
  `DEMO-`, for example `DEMO-C-1a2b3c4d`. When the range has any demo rows, the file
  downloads as `journal-DEMO.csv`. The page warns, before the links, not to import it
  into the club's real QuickBooks company file. transactions.csv keeps its Demo column.
- **A ticket void means a refund.** The money goes back the way it came in: Stripe
  clearing for online orders, Front desk cash for door sales. This is the "Ticket
  voided" posting above, unchanged.
- **All snack bar and pro shop sales are club income.** Vendor-fulfilled offerings post
  like any other, with no "Due to vendors" account.

## Calls made after the builder check (Claude's, for the user to check)

- **Time zone.** Use the organization's `timezone` column, as lib/tickets.ts does. Don't
  hard-code America/New_York.
- **Default range.** The demo seed dates rows relative to today (charges 3–40 days ago,
  tickets within ±14 days), not fixed to Nov–Dec 2026. "Last month" would show almost
  nothing, so the default range is the last 30 days through today.
- **Categories.** Every charge RINQ makes has channel `demo`, so the channel rule never
  fires. A description prefix of "Snack bar" or "Pro shop" wins over the offering kind.
  After that comes the offering kind, then "Other charges".
- **Permission rollout.** `accounts.export` goes to existing Club admin roles through a
  migration insert, as 0005 did for `tickets.manage`. `ensureDefaultRoles` alone won't do
  it.
- **Export log.** It gets its own table (who, range, when), so overlap checks don't
  depend on the change log. Each export also writes a change-log event. Reset clears
  both.
- **Status changes after export.** No code path voids a charge or refunds a payment
  today. Accept the gap: no new `voided_at`/`refunded_at` columns. The page notes that
  RINQ won't post reversals for records changed after they were exported.
- **Account credit.** No code creates account credit or writes `account_credit` payments.
  The posting row stays in the journal for completeness. Those payments are left out of
  the cash view, because no cash moves. A payment beyond what's owed posts its excess to
  Customer credits rather than past zero on A/R. In the cash view it is "Unapplied".
- **Cancelled sessions.** Nothing voids orders on a cancelled session. Their advance
  sales stay in deferred revenue. The page lists them as "deferred, session cancelled"
  so the bookkeeper can deal with them.
- **"Undeposited Funds".** Keep the default name, which is mappable. The mapping table
  notes that newer QBO companies call it "Payments to deposit".

## Decided by the user after the builder check (2026-12-14)

- **Demo rows go into journal.csv, labelled.** Every demo entry's Journal No starts with
  `DEMO-`, for example `DEMO-C-1a2b3c4d`. When the range has any demo rows, the file
  downloads as `journal-DEMO.csv`. The page warns, before the links, not to import it
  into the club's real QuickBooks company file. transactions.csv keeps its Demo column.
- **A ticket void means a refund.** The money goes back the way it came in: Stripe
  clearing for online orders, Front desk cash for door sales. This is the "Ticket
  voided" posting above, unchanged.
- **All snack bar and pro shop sales are club income.** Vendor-fulfilled offerings post
  like any other, with no "Due to vendors" account.

## Calls made after the builder check (Claude's, for the user to check)

- **Time zone.** Use the organization's `timezone` column, as lib/tickets.ts does. Don't
  hard-code America/New_York.
- **Default range.** The demo seed dates rows relative to today (charges 3–40 days ago,
  tickets within ±14 days), not fixed to Nov–Dec 2026. "Last month" would show almost
  nothing, so the default range is the last 30 days through today.
- **Categories.** Every charge RINQ makes has channel `demo`, so the channel rule never
  fires. A description prefix of "Snack bar" or "Pro shop" wins over the offering kind.
  After that comes the offering kind, then "Other charges".
- **Permission rollout.** `accounts.export` goes to existing Club admin roles through a
  migration insert, as 0005 did for `tickets.manage`. `ensureDefaultRoles` alone won't do
  it.
- **Export log.** It gets its own table (who, range, when), so overlap checks don't
  depend on the change log. Each export also writes a change-log event. Reset clears
  both.
- **Status changes after export.** No code path voids a charge or refunds a payment
  today. Accept the gap: no new `voided_at`/`refunded_at` columns. The page notes that
  RINQ won't post reversals for records changed after they were exported.
- **Account credit.** No code creates account credit or writes `account_credit` payments.
  The posting row stays in the journal for completeness. Those payments are left out of
  the cash view, because no cash moves. A payment beyond what's owed posts its excess to
  Customer credits rather than past zero on A/R. In the cash view it is "Unapplied".
- **Cancelled sessions.** Nothing voids orders on a cancelled session. Their advance
  sales stay in deferred revenue. The page lists them as "deferred, session cancelled"
  so the bookkeeper can deal with them.
- **"Undeposited Funds".** Keep the default name, which is mappable. The mapping table
  notes that newer QBO companies call it "Payments to deposit".

## Resume notes (for the next session)

Where this stands on 2026-12-14:

- The user picked approach 1 (GAAP journal + detail file) and asked for detail good
  enough for cash and GAAP analysis.
- This draft has **not** had its builder check and has **not** been approved.

Next steps, in order:

1. Run the brainstorming builder check on this doc (a fresh subagent with
   `builder-check-prompt.md`). Settle the minor findings as Claude's call. Bring the
   user's questions in one message. Put this one first:
   - **Should membership, season-pass and program fees be deferred and recognised over
     the season, rather than at the charge date?**
     - GAAP would defer them. The season is 2026-10-01 to 2027-03-31.
     - Deferring adds a monthly recognition entry per charge.
     - This draft recognises them at the charge date, and only tickets are deferred.
2. Get the user's approval, then write the plan
   (`docs/superpowers/plans/2026-12-14-accounting-export.md`).
3. Run it inline, keeping the ledger. Then have a fresh opus reviewer read the whole
   change and fix the Important findings with TDD.
4. Push to main and wait for the Fly release. Tell the user it's live and ask them to
   press Reset the demo.

Things recon found:
- Demo charges have channel 'demo'. The snack bar and pro shop show only in the
  description prefix.
- No charge is linked to an invoice. Payments are three card payments for memberships.
- Ticket orders carry no payment method: online means card and door means cash.

## Recon notes

