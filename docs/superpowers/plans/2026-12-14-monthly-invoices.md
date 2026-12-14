# Monthly Invoices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** House accounts are invoiced monthly, reminded when overdue, paused past half a season, and restored on payment, all brought up to date whenever an account is looked at.

**Architecture:** `lib/billing.ts` is pure: one account's charges, payments, existing invoices and sent notices in, the invoices to issue, invoice statuses, today's standing (with the day it began), and the notices to send out. `lib/billing-data.ts` loads, applies that plan idempotently under a per-organization advisory lock, and serves the pages. Pages call `catchUp` before reading.

**Tech Stack:** Next.js 16.5 App Router, postgres.js raw SQL, Drizzle schema and drizzle-kit migrations. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-14-monthly-invoices-design.md`

## Global Constraints

- Integer cents. Dates are the org's `timezone`; "today" is `todayIn(org timezone)` from `lib/accounting-data.ts`.
- Only `billing_account.policy = 'credit'` accounts are billed. Pausing needs the org's latest `account` policy settings to have `agingLimit: "half_season"` and `enforcement: "block_charging"`; otherwise standing never becomes `charging_blocked`.
- Invoice: issued on the account's `billing_day`, due 14 days later, holds every posted uninvoiced charge dated before the issue day; period = previous billing day to the day before. Number `YYYY-MM-<first 8 of account id, uppercase, no dashes>` (issue month).
- Coverage by total: the sum of succeeded payments dated on or before a day covers charges oldest first (by occurred_at, then id); invoices are allocated the same way, oldest issue first. Demo and real money are pooled.
- Standing on a day: `charging_blocked` if the oldest uncovered charge is more than half a season old (and enforcement is on); else `reminded` if an issued invoice past its due date has money left; else `good`. `closed` is never changed.
- Half a season = floor(days(season)/2) for the season containing today, else the latest season that started before today, else 91.
- Reminders: one per account per day, on each invoice's due date + 1 and each billing day, when that day has an overdue invoice with money left. Pause notice: once, on the first day of the current paused stretch. Each goes to every adult household member with `can_charge` on the account's household, as a Club office message (`as_office = true`, no author) back-dated to 09:00 club time on its day. None for outside-organization accounts.
- Copy: plain sentences, sentence case. Reminder: "Your house account has {amount} overdue: invoice {number} was due {Mon D}. Pay it on the Account tab." (several invoices: "invoices {n1} and {n2}"). Pause: "Charging to your house account is paused: a charge from {Mon D} is still unpaid after half a season. Pay the balance on the Account tab and you can charge again straight away."
- Never commit real names; smoke stays in the scratchpad.

## Review Focus

- A payment recorded between two page views: the standing is good on the very next view, and no reminder is dated after the payment (data test `pay-restores`).
- Two catch-ups at once (two tabs): one set of invoices, notices and messages (data test `concurrent`).
- A charge back-dated into an already-invoiced period goes on the next invoice, never re-opens the old one (rules test `late-charge`).
- A long gap (no page views for three months): reminders are back-dated on their own days, one per day, and the pause notice is dated the day the pause began (rules test `replay`).
- A household where nobody adult can charge, and an outside org's account: invoices and standing still happen, no messages are attempted (data test `no-recipient`).

---

### Task 1: Notice table and change-log sentence

**Files:** `db/schema/money.ts`, migration `0007_*.sql`, `lib/roles-admin.ts`, `db/billing-check.ts` (new), `package.json`

**Interfaces:**
- Produces table `billing_notice`: id, organizationId, billingAccountId → billing_account, kind text ("reminder" | "paused"), day date, createdAt; unique (billingAccountId, kind, day).
- Produces describe case `billing.standing` → `${a.account}: ${a.label}` where label is "Good standing" | "Reminder sent" | "Charging paused"; the change log shows actor "RINQ" when `actor_person_id` is null and the action starts with `billing.`.
- [ ] **Step 1: Failing check** `db/billing-check.ts` (shape of `db/accounting-check.ts`), section `schema`: table exists with the unique index; describe sentence `describe({action:"billing.standing",before:null,after:{account:"Rivera house account",label:"Charging paused"}}) === "Rivera house account: Charging paused"`. Add `"db:billing:check": "tsx db/billing-check.ts"`.
- [ ] **Step 2: Run** `pnpm -s db:billing:check schema`. Expected: FAIL.
- [ ] **Step 3: Implement**, `pnpm db:generate --name billing_notice`, `pnpm db:migrate`, `pnpm -s db:diagram`.
- [ ] **Step 4: Run** the check, typecheck, `pnpm -s db:check`. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 2: Billing rules (pure)

**Files:** `lib/billing.ts` (new), `db/billing-check.ts` (section `rules`)

**Interfaces:**
- Produces types:
  - `BillCharge = { id: string; day: string; at: Date; cents: number; invoiceId: string | null }` (posted only)
  - `BillPayment = { day: string; cents: number }` (succeeded only)
  - `BillInvoice = { id: string; number: string; issuedOn: string; dueOn: string; totalCents: number }`
  - `AccountIn = { id: string; billingDay: number; charges: BillCharge[]; payments: BillPayment[]; invoices: BillInvoice[]; noticesSent: { kind: "reminder" | "paused"; day: string }[]; halfSeasonDays: number; enforce: boolean; standing: "good" | "reminded" | "charging_blocked" | "closed" }`
  - `NewInvoice = { number: string; issuedOn: string; dueOn: string; periodStart: string; periodEnd: string; chargeIds: string[]; totalCents: number }`
  - `Plan = { newInvoices: NewInvoice[]; statuses: { number: string; paidCents: number; status: "issued" | "partially_paid" | "paid" }[]; standing: AccountIn["standing"]; standingSince: string; notices: { kind: "reminder" | "paused"; day: string; text: string }[] }`
- Produces `billingDays(billingDay: number, from: string, to: string): string[]` (every billing day in [from, to]), `standingOn(a: AccountIn & { allInvoices: BillInvoice[] }, day: string): "good" | "reminded" | "charging_blocked"`, `plan(a: AccountIn, today: string): Plan`.

Algorithm (not fixed by the signatures):
```
invoices: for each billing day d in billingDays(a.billingDay, month-of(earliest uninvoiced charge), today):
  take uninvoiced charges (not taken yet) with day < d → NewInvoice(d, d+14, prevBillingDay(d), d-1, number(d, a.id)); skip if none
  (a number already in a.invoices → skip: idempotent)
allInvoices = a.invoices ∪ new, ordered by issuedOn, number
statuses: allocate sum(payments with day ≤ today) oldest first over allInvoices (a negative total gets 0 paid, status paid)
standingOn(day): covered = Σ payments day ≤ day; walk charges day ≤ day oldest first; first charge not fully covered
  → charging_blocked if enforce and (day − its day) > halfSeasonDays; else reminded if some invoice issuedOn ≤ day, dueOn < day,
  allocated (payments ≤ day) < total; else good
standing today: closed stays closed; else standingOn(today); standingSince = first day of the unbroken run ending today
  (scan back day by day to the earliest charge day)
notices: candidate days = each invoice dueOn+1 and each billing day, ≤ today, ≥ earliest charge day;
  reminder on a candidate if standingOn(day) ≠ good and some invoice is overdue with money left that day, and not in noticesSent;
  paused notice on standingSince when standing today is charging_blocked and not in noticesSent
```
- [ ] **Step 1: Failing check** section `rules` (fixtures only, billingDay 1, halfSeasonDays 91, enforce true): `billingDays(1,"2026-10-15","2026-12-14")` = ["2026-11-01","2026-12-01"]; `invoice-period` Nov charges → one invoice "2026-12-<ID>" issued 2026-12-01 due 2026-12-15 period 2026-11-01..2026-11-30; `idempotent` passing a plan's invoices back as existing gives no new ones; `late-charge` a charge dated Oct 20 but uninvoiced when Nov and Dec invoices exist goes on the next new invoice only; `allocation` $50 paid over invoices of $40 then $30 → paid, partially_paid (10); `good` nothing overdue; `reminded` Oct charge unpaid on Dec 14 → reminded; `paused` charge 100 days old unpaid → charging_blocked; `not-enforced` same with enforce false → reminded; `pay-restores` paying the total → good; `closed` stays closed; `replay` Sept 5 charge unpaid, today Dec 14 → reminders on 2026-10-16, 2026-11-01, 2026-12-01 and paused notice on 2026-12-06 (the first day more than 91 days after Sept 5), standingSince 2026-12-06; `no-repeat` the same days in noticesSent → none; `reminder-text` names the invoice number, amount and due date; `negative-correction` a −$5 charge nets on its invoice.
- [ ] **Step 2: Run** `pnpm -s db:billing:check rules`. Expected: FAIL.
- [ ] **Step 3: Implement** `lib/billing.ts` (no db imports; `usd` from `app/ui` is not importable in lib — format money locally).
- [ ] **Step 4: Run** the check and typecheck. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 3: Catch-up, reads and the pause on registration

**Files:** `lib/billing-data.ts` (new), `lib/commerce.ts` (`registerPerson`, `payBalanceFor`), `db/billing-check.ts` (section `data`)

**Interfaces:**
- Consumes `plan`, `standingOn`, `todayIn` (lib/accounting-data.ts), `can`.
- Produces:
  - `halfSeasonDays(org: string, today: string): Promise<number>`
  - `catchUp(org: string): Promise<void>` — one transaction, `pg_advisory_xact_lock(hashtext('billing:' || org))`; loads every credit account; for each: insert new invoices (status from the plan) and set `charge.invoice_id`, update existing invoice statuses, update standing (+ `standing_changed_at` = standingSince at 00:00 club time, + audit `billing.standing` with actor null when it changed), insert `billing_notice` rows (on conflict do nothing) and, for each new one, a Club office message to each recipient (creating the office conversation if missing) back-dated to 09:00 club time.
  - `catchUpFor(personId: string): Promise<void>` — catchUp of the person's org.
  - `accountBilling(personId: string): Promise<{ standing; since: string; reason: string; lastReminder: string | null; invoices: { number; issuedOn; dueOn; periodStart; periodEnd; totalCents; paidCents; status; demo: boolean }[] } | null>` — the person's first account (same choice as `accountDetail`); reason: paused → "A charge from {Mon D} is still unpaid after half a season. Pay the balance to charge again."; reminded → "Invoice {number} was due {Mon D}."; good → "".
  - `invoiceFor(personId: string, number: string): Promise<{ invoice; lines: { day; description; person: string | null; cents }[]; account: string; demo: boolean } | null>` — only an invoice on an account in the person's household.
  - `aging(viewerId: string): Promise<{ rows: { account; household: string | null; balanceCents; current; d1_30; d31_60; d61_90; d90; standing; lastReminder: string | null }[] } | null>` — null without `accounts.view`; uncovered charges bucketed by days past their invoice's due date (not invoiced or not due → current).
- `registerPerson` returns new result `"paused"` when the actor's account is `charging_blocked` and the price > 0 (after `catchUpFor(actorId)`); `payBalanceFor` runs `catchUpFor` after recording the payment.
- [ ] **Step 1: Failing check** section `data` (throwaway household + credit account + adult member who can charge, charges dated relative to today, cleaned up): catchUp creates the expected invoices and links each charge once; `idempotent` a second catchUp adds nothing (counts of invoices, notices, messages equal); `concurrent` two `Promise.all` catchUps add one set; standing paused for a 100-day charge, its office thread has back-dated reminders and one pause message; `pay-restores` after `payBalanceFor` the standing is good and no notice is dated after today; registering for a paid demo offering while paused returns "paused", a free one is not blocked; `no-recipient` an outside-org account gets invoices and no messages; aging is null for a persona without `accounts.view` and lists the throwaway account for an admin with the 100-day charge in the 90+ bucket; `invoiceFor` refuses another household's invoice; `halfSeasonDays` in season = 91 for 2026-10-01..2027-03-31, summer → latest season's half, no seasons → 91 (use a throwaway org-less computation helper `halfOf(seasons, today)` exported for the test).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm -s db:billing:check`, `pnpm -s db:demo:check --register`, typecheck. Expected: billing PASS; demo:check unchanged from before (it fails the same way on the seed-only database; compare the FAIL lines).
- [ ] **Step 5: Commit.**

### Task 4: Pages

**Files:** `app/account/page.tsx`, `app/account/invoices/[number]/page.tsx` (new), `app/register/page.tsx`, `app/home/page.tsx`, `app/club/page.tsx`, `app/club/billing/page.tsx` (new), `app/app.css` if needed

- Account: `catchUpFor` first; under the standing badge the reason and "Last reminder {Mon D}"; an Invoices section (number links to the invoice page, period, total, due, paid or left, status badge, "Demo" badge when demo).
- Invoice page: printable: club name, account, number, period, issued, due, lines, total, paid, left; "In the real system this invoice would also be emailed." 404 for anything else.
- Register: error copy for "paused": "Your house account is paused until the balance is paid. Pay it on the Account tab, then register."
- Home and Club: `catchUpFor(me.id)` before reading accounts. Club house-accounts card links to Club › Billing.
- Club › Billing (`accounts.view`, else 404): PageHead eyebrow "Club · Billing", title "House accounts"; the aging table with totals row; a line explaining buckets ("Days past the invoice's due date. Current: not invoiced yet or not yet due.").
- [ ] **Step 1: Failing smoke** (scratchpad `smoke.sh` section billing): each persona's Account shows "Invoices"; the paused persona's Account says "Charging paused" and "still unpaid after half a season"; its first invoice page shows "would also be emailed"; another household's invoice number is 404; admin sees `/club/billing` with "90+" and the three personas' accounts; parent persona gets 404 there; Club links to `/club/billing`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** smoke, typecheck, build. Expected: all PASS.
- [ ] **Step 5: Commit.**

### Task 5: Demo reset, docs and the full check run

**Files:** `lib/demo-data.ts`, `db/billing-check.ts` (section `reset`), `db/accounting-check.ts` (only if its reset expectations need the new payment date), `README.md`, `db/README.md`

- Reset, inside the transaction, before seeding persona history: delete `billing_notice`; delete every invoice (unlink charges and payments first); delete every charge and payment on persona house accounts. Persona history by persona index mod 3, dated relative to now:
  - 0 (good): membership charge 40 days ago, payment of the same amount 20 days ago, snack bar 12, pro shop 9, snack bar 3 days ago.
  - 1 (reminded): "Guest pass" charge $15 60 days ago, the membership 40 days ago, the three recent charges; no payment.
  - 2 (paused): "Pro shop: skates" $120 100 days ago, the membership 40 days ago, the three recent charges; no payment.
  After `seedMessages`, run `catchUp` for every organization.
- [ ] **Step 1: Failing check** section `reset`: after `loadDemo()`: persona 0 good, 1 reminded, 2 paused; every persona balance > 0; invoices exist and every posted charge dated before the latest billing day is on exactly one; persona 2's office thread has the pause message; a second `loadDemo()` gives the same counts; `pnpm -s db:accounting:check reset` still passes.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, docs: README bullet for billing; db/README Money row mentions invoices, notices and catch-up; Change log row mentions standing changes.
- [ ] **Step 4: Run all checks**: `db:billing:check`, `db:accounting:check`, `db:rbac:check`, `db:messages:check`, typecheck, `db:check`, build, smoke. Expected: all passed; tickets/forms/rsvp/demo checks fail only as they did before (seed-only database).
- [ ] **Step 5: Commit.**
