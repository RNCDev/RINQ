# Accounting Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Club › Accounting lets a holder of `accounts.export` pick a date range, see what RINQ would post, and download a QuickBooks journal (accrual), a cash/accrual detail file and a customer list.

**Architecture:** `lib/accounting.ts` holds a pure `post(records, range, mapping)` that turns charges, payments and ticket orders into journal lines and detail rows; everything else (loading records, CSV, mapping, export log) wraps it. One route handler serves the three files. The page mirrors Club › Tickets.

**Tech Stack:** Next.js 16.5 App Router (route handlers per `node_modules/next/dist/docs/app/api-reference/file-conventions/route.md`), postgres.js raw SQL, Drizzle schema and drizzle-kit migrations. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-14-accounting-export-design.md`

## Global Constraints

- Money is integer cents everywhere; dollars with two decimals only when written to CSV or shown.
- Event dates are the org's `timezone` column (`(ts at time zone o.timezone)::date`), never hard-coded.
- Demo: a charge with `channel = 'demo'` or a demo offering, a payment with `processor_ref like 'demo%'`, a ticket order with `demo = true`. Demo entries' Journal No starts `DEMO-`; the journal downloads as `journal-DEMO.csv` when it holds any demo entry; the page warns before the links not to import it into the club's real company file.
- Journal Nos: `C-<first 8 of charge id>`, `P-<first 8 of payment id>`, `T-<code>`, `TR-<code>`, `TV-<code>`.
- Default QBO account names have no colons. Mapped names: 1–100 chars, no `:`, no control characters.
- CSV cells starting with `=`, `+`, `-` or `@` get a leading `'`, except amount columns, which are plain numbers.
- Default range: the last 30 days through today. Ranges: valid ISO dates, from ≤ to, at most 366 days.
- Copy: plain sentences, sentence case, as elsewhere. Never commit real names; smoke scripts stay in the scratchpad.

## Review Focus

- A payment larger than what's owed: A/R never goes below zero in the journal; the excess credits Customer credits and is "Unapplied" in the cash view (rules test `overpayment`).
- A ticket bought online before its skate and voided before the skate: no recognition entry, the void reverses deferred revenue; voided after the skate reverses income (rules tests `void-before`, `void-after`).
- An event at 11:30 pm New York on the last day of the range is inside it; 12:30 am the next day is not (rules test `tz-boundary`, data test `tz-sql`).
- Two overlapping journal downloads: the second page load names the first export (data test `overlap`).
- Junk query values (`from=__proto__`, `to=2026-13-40`, `file=../x`) give the default range or 404, never a 500 (smoke).

---

### Task 1: Tables, permission and change-log sentences

**Files:** `db/schema/accounting.ts` (new), `db/schema/index.ts`, migration `0006_*.sql` (generated plus data step), `lib/permissions.ts`, `lib/roles-defaults.ts`, `lib/roles-admin.ts`, `db/accounting-check.ts` (new), `package.json`

**Interfaces:**
- Produces tables:
  - `accounting_mapping`: id, organizationId, key text, account text, createdAt; unique (organizationId, key). A row exists only when an admin changed the default.
  - `accounting_export`: id, organizationId, actorPersonId → person, fromDay date, toDay date, file text ("journal", "transactions", "customers"), demo bool, createdAt; index (organizationId, fromDay).
- Produces `PermissionKey` gains `"accounts.export"`: label "Export to QuickBooks", description "Download the club's journal and change how RINQ's money maps to QuickBooks accounts.", not scopable. Default: `club_admin`.
- Produces `describe` cases: `accounting.export` → `exported ${a.file} for ${a.range} for QuickBooks`; `accounting.mapping` → `mapped ${a.label} to “${a.account}”`.

- [ ] **Step 1: Failing check** `db/accounting-check.ts` (same shape as `db/tickets-check.ts`: `ok()`, sections by argv, `assertDevDatabase`), section `schema`: both tables exist; `club_admin` holds `accounts.export`; `coach` doesn't; `describe({action:"accounting.export",…,after:{file:"journal.csv",range:"Nov 1–30, 2026"}})` === `exported journal.csv for Nov 1–30, 2026 for QuickBooks`; `describe({action:"accounting.mapping",…,after:{label:"Snack bar",account:"Concessions"}})` === `mapped Snack bar to “Concessions”`. Add `"db:accounting:check": "tsx db/accounting-check.ts"`.
- [ ] **Step 2: Run** `pnpm -s db:accounting:check schema`. Expected: FAIL.
- [ ] **Step 3: Implement** schema, `pnpm db:generate`, append the 0005-shaped data step with `('club_admin', 'accounts.export')`, `pnpm db:migrate`, permission, default, describe.
- [ ] **Step 4: Run** the check, `pnpm -s db:rbac:check`, typecheck, `pnpm -s db:diagram`, `pnpm -s db:check`. Expected: all PASS (rbac's tab snapshot unchanged: no new tab).
- [ ] **Step 5: Commit.**

### Task 2: Posting rules (pure)

**Files:** `lib/accounting.ts` (new), `db/accounting-check.ts` (section `rules`)

**Interfaces:**
- Produces types:
  - `Key` = category keys `"membership" | "season_pass" | "program_registration" | "punch_card" | "ticket" | "guest_pass" | "locker" | "ice_contract" | "product" | "service" | "snack_bar" | "pro_shop" | "other" | "admission" | "rental"` and role keys `"ar" | "stripe" | "undeposited" | "desk_cash" | "deferred_tickets" | "customer_credits"`.
  - `ChargeRec = { id; account: string /* billing account id */; customer: string; day: string; at: Date; cents: number; status: "pending" | "posted" | "voided"; description: string; offeringKind: string | null; demo: boolean }`
  - `PaymentRec = { id; account; customer; day: string | null; at: Date | null; cents; method: "card" | "ach" | "cash" | "check" | "account_credit"; status; demo }`
  - `OrderRec = { code; channel: "online" | "door"; status: "valid" | "checked_in" | "void"; saleDay: string; sessionDay: string; sessionCancelled: boolean; voidDay: string | null; admissionCents: number /* admission+member+under4 lines */; rentalCents: number; demo: boolean }`
  - `JournalLine = { no: string; day: string; account: string; debit: number; credit: number; description: string; name: string; demo: boolean }`
  - `DetailRow = { day; basis: "Accrual" | "Cash" | "Both"; type: "charge" | "payment" | "ticket sale" | "ticket recognised" | "ticket void"; ref; customer; category: string /* label */; account; cents: number; method: string; description; sessionDay: string; demo: boolean }`
  - `Posted = { journal: JournalLine[]; rows: DetailRow[]; customers: string[]; skipped: { voidedCharges; pendingCharges; pendingPayments; failedPayments; refundedPayments; freeOrders; cancelledDeferred: { code; sessionDay; cents }[] }; totals: { debit; credit; unbalanced: string[] }; byCategory: { label; account; accrual; cash }[]; demo: boolean }`
- Produces `DEFAULTS: Record<Key, { label: string; account: string }>`: membership Membership / "Membership dues"; season_pass Season pass / "Season pass sales"; program_registration Programs / "Program fees"; punch_card Punch cards / "Punch card sales"; ticket Tickets (catalog) / "Ticket sales"; guest_pass Guest passes / "Guest fees"; locker Lockers / "Locker rentals"; ice_contract Ice contracts / "Ice rental income"; product Products / "Merchandise sales"; service Services / "Service income"; snack_bar Snack bar / "Snack bar sales"; pro_shop Pro shop / "Pro shop sales"; other Other charges / "Other income"; admission Public skating admission / "Public skating admission"; rental Skate rental / "Skate rental"; ar Accounts receivable / "Accounts Receivable (A/R)"; stripe Stripe clearing / "Stripe clearing"; undeposited Cash and checks to deposit / "Undeposited Funds"; desk_cash Front desk cash / "Front desk cash"; deferred_tickets Tickets sold ahead / "Deferred ticket revenue"; customer_credits Customer credits / "Customer credits".
- Produces `categoryOf(c: Pick<ChargeRec, "description" | "offeringKind">): Key` — description starting "Snack bar" → snack_bar, "Pro shop" → pro_shop (case-insensitive), else a known offering kind, else other.
- Produces `post(input: { charges: ChargeRec[]; payments: PaymentRec[]; orders: OrderRec[] }, range: { from: string; to: string }, accounts: Record<Key, string>): Posted`. `charges`/`payments` include every record of the accounts up to `to` (history is needed for FIFO); only events dated in range are emitted.

Algorithm (not determined by the signature):
```
per billing account, walk posted charges and succeeded payments by (at, charges before payments at equal times):
  charge → open.push({cents, key}); emit if in range: journal Dr ar / Cr key; row Accrual.
  payment → applied = FIFO over open charges (partial allowed); excess = cents − applied total.
    debit account by method: card/ach → stripe, cash/check → undeposited, account_credit → customer_credits.
    journal (if in range): Dr method account cents; Cr ar applied; Cr customer_credits excess (when > 0).
    rows (if in range, and method ≠ account_credit): one Cash row per (category of applied charge) summed, plus "Unapplied" for excess.
tickets, per order with admission+rental > 0 (else freeOrders++ and one Both row of 0 if sale in range):
  cash = online → stripe, door → desk_cash; ahead = saleDay < sessionDay.
  sale (saleDay in range): ahead → Dr cash / Cr deferred_tickets, row Cash per kind; else Dr cash / Cr admission,rental, row Both per kind.
  voidedBeforeSession = status void and voidDay < sessionDay.
  recognise (ahead, not voidedBeforeSession, not sessionCancelled, sessionDay in range): Dr deferred_tickets / Cr admission,rental, row Accrual per kind.
  ahead and sessionCancelled and not void → skipped.cancelledDeferred.
  void (voidDay in range): Cr cash; Dr deferred_tickets if voidedBeforeSession else admission,rental; rows negative, Cash for the deferred case, Both otherwise.
journal Nos: C-/P-/T-/TR-/TV- as Global Constraints, prefixed DEMO- when demo. Every entry must balance; unbalanced lists any that don't.
skip counts: charges voided/pending; payments pending/failed/refunded; payments with null day are skipped by status.
```

- [ ] **Step 1: Failing check** section `rules`, fixtures only (no DB): `categoryOf` cases ("Snack bar: hot chocolate" with kind product → snack_bar; kind membership → membership; null → other); `charge-posts` Dr A/R Cr Membership dues, Journal No `C-xxxxxxxx`; `payment-fifo` a $50 payment over a $40 membership and $20 snack bar → Cash rows Membership 40, Snack bar 10; `overpayment` $100 over $60 owed → Cr A/R 60, Cr Customer credits 40, Unapplied 40; `account-credit` posts Dr Customer credits and has no Cash rows; `ticket-ahead` sale Dec 10 for Dec 18 in range Dec 1–31 → T- Dr Stripe Cr Deferred, TR- on Dec 18 Dr Deferred Cr admission/rental; `ticket-same-day` door sale → Dr Front desk cash Cr income, rows Both; `void-before` → no TR, TV- Dr Deferred Cr Stripe; `void-after` → TV- Dr income Cr Stripe; `cancelled` → listed in cancelledDeferred, no TR; `free-order` → freeOrders 1, no journal lines; `tz-boundary` events dated 12-31 in, 01-01 out of a range ending 12-31; skipped counts for each status; `demo` → Journal No `DEMO-C-…`, `demo` true; every fixture's debits equal credits and `unbalanced` is empty; accrual vs cash totals per category match hand sums.
- [ ] **Step 2: Run** `pnpm -s db:accounting:check rules`. Expected: FAIL.
- [ ] **Step 3: Implement** `lib/accounting.ts` (pure part; no imports from db).
- [ ] **Step 4: Run** the check and typecheck. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 3: Loading, CSV, mapping and the export log

**Files:** `lib/accounting.ts` (data part, or `lib/accounting-data.ts` if the pure file passes ~300 lines), `db/accounting-check.ts` (section `data`)

**Interfaces:**
- Consumes `post`, `DEFAULTS`, `can`.
- Produces:
  - `parseRange(from?: unknown, to?: unknown, today: string): { from: string; to: string }` — default last 30 days through today; junk → default.
  - `accountsFor(org): Promise<Record<Key, string>>` — defaults overlaid with `accounting_mapping`.
  - `loadRecords(org, to: string): Promise<{ charges; payments; orders }>` — dates via the org timezone; orders whose sale, session or void day is ≤ `to`.
  - `accountingView(viewerId, range): Promise<(Posted & { range; overlaps: { by: string; at: Date; from: string; to: string }[]; mapping: { key; label; account; changed: boolean }[]; exports: { by; at; file; from; to }[] }) | null>` — null without `accounts.export`. Overlaps: earlier `journal` exports where fromDay ≤ to and toDay ≥ from.
  - `csv(rows: (string | number)[][]): string` — RFC 4180 quoting, CRLF, formula prefix on string cells only.
  - `files(posted): { journal: string; transactions: string; customers: string }` — journal headers `Journal No,Journal Date,Account,Debits,Credits,Description,Name` (check against Intuit's sample template before shipping; ledger any change), dates `MM/DD/YYYY`, blank for a zero debit/credit; transactions headers `Date,Basis,Type,Ref,Customer,Category,QBO account,Amount,Method,Description,Session date,Demo`; customers header `Name`.
  - `download(viewerId, file: "journal" | "transactions" | "customers", range): Promise<{ name: string; body: string } | null>` — null without permission; writes `accounting_export` and an `accounting.export` audit event (range as "Nov 1–30, 2026"); name `journal-DEMO.csv` when demo.
  - `setMapping(viewerId, key: string, account: string): Promise<"ok" | "invalid" | "notfound">` — permission, known key, name rules; same as default → delete the row; audit `accounting.mapping`.
- [ ] **Step 1: Failing check** section `data` (throwaway account, charges and payments, cleaned up): `tz-sql` a charge at 2026-12-01 04:30Z falls on Nov 30; `parseRange` junk and reversed ranges → default; `csv` quotes commas and quotes, prefixes `=SUM(1)` and `-x` but writes `-12.50` amount as a number; journal file headers and `MM/DD/YYYY`; `download` writes an export row and an audit row; `overlap` a second view over an overlapping range lists the first; non-holder gets null from view, download and setMapping; `setMapping` refuses "A:B", "", 101 chars and an unknown key; mapping to "Concessions" changes the snack bar journal account; mapping back to default removes the row.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm -s db:accounting:check`, typecheck. Expected: all PASS.
- [ ] **Step 5: Commit.**

### Task 4: Club › Accounting page and downloads

**Files:** `app/club/accounting/{page.tsx, actions.ts}`, `app/club/accounting/[file]/route.ts`, `app/club/page.tsx` (link "Accounting" for `accounts.export`), `app/app.css` if needed

**Interfaces:**
- Consumes Task 3.
- Route: `GET /club/accounting/journal.csv?from&to` (also `transactions.csv`, `customers.csv`): `currentPerson()`; unknown file, no person or no permission → 404; else `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="<name>"`, `Cache-Control: no-store`.
- Page (`PageHead` eyebrow "Club · Accounting", title "Export to QuickBooks"): date form (GET, from/to); demo insight "The money shown is demo data." when `demo`; overlap insight in the spec's words ("Nov 1–30 overlaps an export Jon made on Dec 2. Importing both into QuickBooks would post those entries twice."); DEMO warning "This journal holds demo entries. Don't import it into the club's real QuickBooks company file."; three download links; summary: debits, credits, "Balanced" or the unbalanced Journal Nos; revenue by category table (category, QBO account, accrual, cash); left-out counts in plain words; cancelled-session deferred list; the note "RINQ won't post corrections for records changed after they were exported."; the mapping table (one form per row, Save; error "Account names need 1–100 characters and no colons."; the Undeposited Funds row notes "Newer QuickBooks companies call this Payments to deposit."); earlier exports list.

- [ ] **Step 1: Failing smoke** (scratchpad `smoke.sh` section `accounting`, curl with the `rinq_dev_person` cookie): admin persona sees "Export to QuickBooks", "Balanced", "demo data" and a link to `journal.csv`; `journal.csv` downloads with `Content-Disposition` `journal-DEMO.csv` and the header line; parent persona gets 404 on the page and on all three files; `?from=__proto__&to=2026-13-40` is 200; `/club/accounting/x.csv` and `/club/accounting/..%2Fx` are 404; after a download the page lists it and a second load warns about overlap.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** smoke, typecheck, `pnpm build`, and a browser walk as the admin: pick a range, download all three, open the journal (balanced, DEMO- numbers), change the snack bar account and see the summary follow, the change log shows both sentences.
- [ ] **Step 5: Commit.**

### Task 5: Demo reset, docs and the full check run

**Files:** `lib/demo-data.ts`, `db/accounting-check.ts` (section `reset`), `README.md`, `db/README.md`, `db/SCHEMA.md`

- [ ] **Step 1: Failing check** section `reset`: after a mapping change and a download, `loadDemo()` leaves no `accounting_mapping` or `accounting_export` rows; after reset, the default range's view has charges, payments and ticket sales, is balanced, and `demo` is true.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** in the `loadDemo` transaction: delete both tables' rows (before `audit_event` is cleared).
- [ ] **Step 4: Run all checks**: `db:accounting:check`, `db:tickets:check`, `db:rbac:check`, `db:messages:check`, `db:forms:check`, `db:rsvp:check`, `db:demo:check --register --fixes`, typecheck, `db:check`, smoke. Expected: all passed.
- [ ] **Step 5: Commit.**
