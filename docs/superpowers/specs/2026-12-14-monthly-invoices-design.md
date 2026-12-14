# Monthly invoices and the unpaid-balance rule: design

Date: 2026-12-14. Status: builder-checked; awaiting approval.

## Intent

Wissahickon members put things on their house account and settle it monthly. The club's
hard rule (doc 01, "Settlement"): **no balance may stay unpaid longer than half a season**.
Reminders come first; then the member is **blocked from charging** to the account until it
is paid. Each month the member gets an **electronic invoice** they can pay.

The board is deciding whether RINQ can replace WSConnect. RINQ already takes charges, takes
payments and exports to QuickBooks. This closes the money loop the club actually runs:
invoice, remind, pause, pay, back in good standing, without anyone at the office doing it
by hand.

## What exists today

- `invoice` table (number, period, issued, due, total, status draft/issued/partially_paid/paid/void)
  and `charge.invoice_id`, `payment.invoice_id`. Nothing creates invoices; the seed has one.
- `billing_account.billing_day` (1–28, default 1), `standing` (good, reminded,
  charging_blocked, closed) and `standing_changed_at`. Home and Account show standing as a
  badge; nothing changes it.
- The account policy is stored: `{cycle: monthly, agingLimit: half_season, enforcement: block_charging}`.
- Seasons: `season` rows with start and end dates (2026–27 runs Oct 1 to Mar 31).
- The only thing that charges an account is online registration (`registerPerson`).
- "Pay balance" on Account records one demo card payment for the whole balance, with no invoice.
- Each member has a private Club office thread in Messages.

## Decided by the user

- **Approach: catch up on page view.** No scheduled job. Any page that shows an account
  first brings billing up to date for today. Running it twice changes nothing.
- **Paying in full restores good standing automatically.** No one at the club reinstates it.
- **The rule as read (confirmed):**
  1. On the billing day (the 1st by default), each account with uninvoiced charges gets an
     invoice for them, due 14 days later (the 15th).
  2. An invoice still unpaid after its due date → standing "Reminder sent", and a reminder
     is sent; another goes on each billing day while it stays unpaid.
  3. The oldest unpaid charge is older than half the current season → "Charging paused".
  4. Paying in full → "Good standing".

## Approaches considered

1. **Catch up on page view (chosen).** Always matches the calendar, needs no infrastructure,
   and the same function can later run on a timer.
2. **A nightly job on Fly.** The real-world shape, but the demo can't show time passing and it
   needs scheduling set up. Worth doing at launch.
3. **A "Run billing" button for staff.** Billing would depend on someone remembering, the
   opposite of what the rule is for.

## Goals

- Invoices: issued on the billing day for every uninvoiced posted charge dated before that
  day. Number, period, issued date, due date, total, and the charges on it.
- Payments pay the oldest invoice first; each invoice shows paid, partly paid or unpaid.
- Standing follows the rule above, recomputed on every catch-up and right after a payment.
- Reminders go to the member's Club office thread, from the "Club office", and the account
  page shows when the last one was sent.
- While charging is paused, nothing new can be put on the account: registering for a paid
  program says so and points to Account. Free registrations still work.
- Members see their invoices on Account, and each invoice as its own page they could print.
- Staff with "See house accounts" see an aging report: every account's balance split by age,
  its standing and its last reminder.
- Reset the demo leaves accounts in all three standings.

## Non-goals

- Email or text. Reminders are messages in RINQ, like tickets ("in the real system this
  would also be emailed").
- Real payments, Stripe invoices, partial-payment amounts chosen by the member, payment plans.
- Credit limits (`credit_limit_cents`), late fees, interest.
- Editing or voiding an issued invoice. A late or back-dated charge goes on the next invoice.
- A snack bar or pro shop till. When one is built it must check the same pause.
- Any change to the QuickBooks export: charges already post on their own date; invoices
  are a billing document, not a journal event.

## Anti-goals

- Charging paused for someone who doesn't owe anything, or not lifted the moment they pay.
- A charge on two invoices, or a posted charge dated before the last billing day on none.
- A reminder sent twice for the same invoice on the same billing day, or sent to someone
  who has paid.
- Catch-up that issues duplicate invoices when two pages load at once.
- Demo money presented as real: demo invoices are marked as such, like the rest.

## How it works

**Catch-up** (`catchUp(orgId)`, idempotent, one transaction, advisory lock per organization
so two page loads can't both issue):
1. For each billing account, for each billing day from the first uninvoiced charge up to
   today (club time zone): create one invoice holding every posted, uninvoiced charge with
   `occurred_at` before that billing day. Period: the previous billing day to the day before
   this one. Due: billing day + 14. Skip if there are no such charges.
2. Allocate succeeded payments to invoices oldest first (by issue date, then number);
   set each invoice to issued, partially_paid or paid. Derived, so it can be recomputed.
3. Standing per account (closed accounts are left alone):
   - **Charging paused** if the oldest charge not yet covered by payments (payments cover
     charges oldest first, the same rule the QuickBooks cash view uses) is older than half
     the current season.
   - else **Reminder sent** if an invoice past its due date has money left on it;
   - else **Good standing**.
   On a change, set `standing_changed_at` and write a change-log event.
4. Reminders: for each invoice past due with money left, one reminder per billing day
   (the first the day after it's due), recorded so it isn't sent twice. When an account
   becomes paused, one message says charging is paused and how to pay.

**Half a season**: half the length of the season containing today; if none does (the summer
gap), the most recent season; if there are no seasons, 91 days.

**Who gets reminders**: every adult in the account's household who can charge to it. An
account belonging to an outside organization gets none (it still shows in the aging report).

**Paying**: "Pay balance" stays, records the payment, then runs catch-up for that account
so the standing and invoices update at once.

## Pages

- **Account**: the standing with its reason ("Charging paused: a charge from Aug 30 is still
  unpaid. Pay the balance to charge again."), the last reminder date, an Invoices list
  (number, period, total, due, paid or left to pay, status), and each invoice at
  `/account/invoices/<number>`.
- **Register**: a paused account can't register for paid programs; the message says why.
- **Club › Billing** (`/club/billing`, "See house accounts"): aging report: account,
  balance, current (not yet due), 1–30, 31–60, 61–90 and over 90 days past due, standing,
  last reminder. Linked from the Club page's house accounts card.

## Demo

Reset seeds history per persona (by order, repeating), dated relative to today so it never
goes stale:
- one fully paid → Good standing;
- one with a charge about 60 days old and unpaid → its invoice is past due → Reminder sent;
- one with a charge about 100 days old and unpaid → Charging paused.
Invoices and reminders are created by the first catch-up after reset, not by the seed.

## Checks

`db:billing:check`: invoicing (periods, due dates, every charge on exactly one invoice,
idempotence, two concurrent catch-ups), allocation, the three standings and the automatic
return to good standing on payment, half-season length (in season, summer gap, no season),
reminders (once per billing day, none after paying, the paused message), the pause on
registration, permission on the aging report, and reset. The smoke script gets the Account,
invoice and Club › Billing pages.

## Calls made after the builder check (Claude's, for the user to check)

- **Catch-up replays history.** When it covers several missed billing days, it writes what
  would have happened on each: invoices, reminders and the pause message are dated on their
  own day (messages back-dated), and `standing_changed_at` is the day the standing changed.
  So the member's thread reads like a real history, never several identical messages
  stamped "now".
- **One reminder per account per billing day**, listing every overdue invoice and the amount
  left. "Last reminder" on Account and in the aging report is the latest of these.
- **Billing pools all money on the account.** Payments cover charges oldest first across
  every charge and payment on the account, demo or not, the same total the balance on
  Account and Home shows. (The QuickBooks export keeps demo and real money apart for the
  books; billing is about what the member owes.) Paying the balance in full therefore
  always restores good standing.
- **Coverage is by total, not by date:** the sum of succeeded payments covers charges oldest
  first; what's left uncovered is unpaid. Invoices are allocated the same way, oldest first.
- **Reset gives persona accounts only demo history.** On a demo database, reset deletes
  every invoice and reminder, and every charge and payment on the persona house accounts
  (including the fixed-date seed money on the Rivera and Kim accounts), before seeding the
  relative-dated history. Otherwise the seed's fixed December 2026 charges would age into
  "Charging paused" by March and the demo would go stale. Accounts that aren't personas'
  are left alone.
- **"Fully paid" means nothing past due**: that persona keeps charges from this month that
  aren't invoiced yet, so its balance stays above zero (db/demo-check.ts requires that).
  The seeded payments are rebuilt so they cover exactly the history each persona needs.
- **Only `credit` accounts** (the house-account policy) are invoiced, reminded and paused;
  `pay_now` and `prepaid` accounts are left alone. The account policy row's `agingLimit:
  half_season` and `enforcement: block_charging` are the only values understood; a
  different stored value means "don't enforce" rather than a guess.
- **Invoices are marked demo** when any charge on them is demo (derived, no column), and say
  so on the invoice page.
- **Credits on invoices**: a negative correction charge nets on the invoice it falls in; an
  invoice total below zero shows as a credit. `account_credit` payments count as payments.
- **Outside organizations' accounts** get invoices and standings but no reminder messages
  (no member to send them to); the aging report shows them.
- **Account shows the first house account** as today; the aging report shows every account.
- The smoke script stays in the session scratchpad, as before.

## Left to the builder

- Storage for reminders (a table, or a marker on the message), and invoice number format.
- Whether catch-up runs per organization or per account on the Account page.
- Page layout, following Account and Club › Accounting.
