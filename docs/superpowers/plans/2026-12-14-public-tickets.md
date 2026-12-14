# Public Session Tickets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Public skating becomes real sessions on the rink schedule; anyone behind the demo password buys tickets online (members at a series/session member discount); staff check in, sell walk-ins and set prices.

**Architecture:** A "Public skating" allocation plan, made idempotently by `ensurePublicSchedule` (dev and live alike), holds `public` allocations tied to three ticket series. Orders are their own tables (guests have no house account). `lib/tickets.ts` holds every rule; pages are thin. Behind the demo gate: `/tickets/*`, `/desk`, `/club/tickets`.

**Tech Stack:** Next.js 16.5 App Router (read `node_modules/next/dist/docs/` before using an API), postgres.js raw SQL plus Drizzle schema and drizzle-kit migrations, `qrcode` (new dependency, SVG on the server).

**Spec:** `docs/superpowers/specs/2026-12-14-public-tickets-design.md`

## Global Constraints

- Paying changes only the database: no card, no email. The ticket page says "In the real system this ticket would be emailed to you."
- Demo orders: buyer name "Demo guest", `demo = true`, never tied to a person. No member (real or persona) gets seeded orders.
- Series defaults: Friday night public skating $10 / $4 rental; Saturday afternoon public skating $8 / $4; Holiday afternoons $8 / $4; member discount 100; capacity 200.
- Member discount applies to admission only. Under 4: free, counts toward headcount and capacity. At most 20 tickets (admissions + under 4) per order.
- Codes: 10 characters from `ACDEFGHJKMNPQRTUVWXY34679`, from `crypto.randomInt`.
- Ticket page shows the buyer's first name only, never the email.
- Strangers (no demo pass) keep today's copy "Tickets at the door: no online sales"; past the demo pass the Calendar and Visit pages say "Buy online or at the door".
- Copy style: plain sentences, sentence case, no jargon, as elsewhere in the app.
- Never commit real names; smoke and walk scripts stay in the scratchpad.

## Review Focus

- Two sales racing for the last seats: one is refused "soldout"; the headcount never exceeds capacity.
- A guest (or a crafted form) sending member lines or person ids gets no member price: member lines need a persona log-in, a person in the viewer's household or wards, and that person a member.
- A code for another session, already checked in, void, malformed, or unknown checks nobody in and says which.
- Changing a series or override never re-prices sold orders; a blank override falls back to the series.
- `/tickets/*`, `/desk` and `/club/tickets` are not public paths; malformed ids, codes and `__proto__` query values never 500.

---

### Task 1: Schema, permissions and the Front desk tab

**Files:** `db/schema/enums.ts`, `db/schema/tickets.ts` (new), `db/schema/schedule.ts`, `db/schema/index.ts`, migration `0005_*.sql` (generated plus data step), `lib/permissions.ts`, `lib/roles-defaults.ts`, `lib/nav.ts`, `lib/roles-admin.ts` (describe), `db/tickets-check.ts` (new), `package.json`

**Interfaces:**
- Produces enums `ticketChannel` ("online", "door"), `ticketStatus` ("valid", "checked_in", "void"), `ticketLineKind` ("admission", "member", "under4", "rental").
- Produces tables:
  - `ticket_series`: id, organizationId, key text (unique per org: "friday", "saturday", "holiday"), name, admissionCents int, rentalCents int, memberDiscountPct smallint check 0–100, capacity int > 0, createdAt.
  - `allocation.ticket_series_id` uuid nullable → ticket_series.
  - `ticket_override`: id, organizationId, sessionId unique → scheduled_session, admissionCents, rentalCents, memberDiscountPct (check 0–100), capacity, all nullable.
  - `ticket_order`: id, organizationId, sessionId, code text unique, buyerName text, buyerEmail text, buyerPersonId uuid → person, soldByPersonId → person, channel, status default valid, totalCents int ≥ 0, checkedInAt, checkedInByPersonId, voidedAt, voidedByPersonId, demo bool default false, createdAt. Index (sessionId, status).
  - `ticket_line`: id, organizationId, orderId → ticket_order, kind, personId → person nullable, quantity int > 0, unitCents int ≥ 0, discountPct smallint, amountCents int ≥ 0.
- Produces `PermissionKey` gains `"tickets.sell"` (label "Sell tickets", "The Front desk: check people in, sell walk-ins, look up members.", not scopable) and `"tickets.manage"` (label "Set ticket prices", "Prices, member discount and capacity for public sessions.", not scopable).
- Produces `Tab` gains `"desk"`: label "Front desk", href `/desk`, shown to `can(id, "tickets.sell")`, placed before "club".
- Produces `describe` cases: `tickets.void` → `voided ticket ${code} for “${title}” on ${day}`; `tickets.series` → `changed ${name}: ${changes}`; `tickets.override` → `changed tickets for “${title}” on ${day}: ${changes}` (changes = comma-joined "admission $10 → $12" style phrases, precomputed into `after.changes`).

- [ ] **Step 1: Failing check** `db/tickets-check.ts` section `schema`: the five tables and the allocation column exist; `club_admin`, `club_staff`, `front_desk` roles (unedited) hold `tickets.sell`; `club_admin` holds `tickets.manage`; `tabsFor(staff persona)` includes "desk" and a parent persona's doesn't; describe sentences for the three actions. Add `"db:tickets:check": "tsx db/tickets-check.ts"`.
- [ ] **Step 2: Run** `pnpm -s db:tickets:check schema`. Expected: FAIL.
- [ ] **Step 3: Implement** schema, `pnpm db:generate`, append the data step (same shape as 0003: `('club_admin', 'tickets.sell'), ('club_staff', 'tickets.sell'), ('front_desk', 'tickets.sell'), ('club_admin', 'tickets.manage')`), `pnpm db:migrate`, permissions, defaults, nav, describe. A placeholder `/desk` page that 404s unless `can(tickets.sell)`, so the tab never leads nowhere.
- [ ] **Step 4: Run** `pnpm -s db:tickets:check schema`, `RINQ_TABS_SNAPSHOT=… pnpm -s db:rbac:check`, typecheck, `pnpm -s db:diagram`. Expected: tickets PASS; rbac passes except the tab snapshot, whose diff must be only the staff persona's new "Front desk" tab. Rule and ledger the snapshot rebuild.
- [ ] **Step 5: Commit.**

### Task 2: Public skating on the rink schedule

**Files:** `lib/public-skating.ts` (new), `db/sample-schedule.ts`, `lib/club.ts`, `app/(public)/calendar/page.tsx`, `app/page.tsx`, `db/tickets-check.ts` (section `schedule`)

**Interfaces:**
- Consumes Task 1 tables.
- Produces `ensurePublicSchedule(orgId: string): Promise<void>` — idempotent; fast path when the "Public skating" plan exists with sessions. Creates: plan "Public skating" (published), the three `ticket_series` with defaults (only if missing), allocations on "Main rink" (`kind = 'public'`): Friday weekly 20:30–22:30 2026-09-11..2027-06-18 → friday; Saturday weekly 12:45–14:15 2026-09-12..2027-05-22 → saturday; one per holiday date 12:30–14:30 → holiday. Sessions: for each day in those ranges, `publicDay(day).filter(kind === "skate")` (club.ts stays the definition), status `completed` if ended, `cancelled` with "Club closed for the holiday" on 2026-12-25 and 2027-01-01, else `confirmed`. Then **makes room** on the main rink in the sample plan (`SAMPLE_PLAN`): moves allocations and all their sessions by a fixed table — Saturday 12:00→17:00 and 13:15→18:15, Friday shared 21:45→22:30 (same durations) — and cancels any sample session still overlapping a public session that day with "Ice given to holiday public skating". Idempotent: moves match on the old start time only.
- Produces `SERIES_DEFAULTS: Record<"friday" | "saturday" | "holiday", { name: string; admissionCents: number; rentalCents: number; memberDiscountPct: number; capacity: number }>`.
- Produces `publicSkates(orgId: string, from: string, days: number): Promise<PublicSkate[]>` where `PublicSkate = PublicSession & { sessionId: string; status: string; seatsLeft: number; admissionCents: number; rentalCents: number }` (price label rebuilt from the effective values: "$10 · $4 rental"). Headcount for seats comes from Task 3's `headcount`; until then count lines directly with the same SQL, kept in one exported helper `soldSql` in `lib/public-skating.ts` that Task 3 reuses.
- Produces `nextPublicSkateFromDb(orgId, today, minute)`.
- `generateSampleSchedule` calls `ensurePublicSchedule` at its end. `publicDays` keeps lessons, Learn to Play and events; the Calendar merges DB skates in. Cancelled public sessions show with a "Cancelled" badge and their reason, no price.

- [ ] **Step 1: Failing check** section `schedule`: after `ensurePublicSchedule(org)` twice, counts are equal; every `publicDay(d)` skate in the next 60 days has exactly one public session at that start; Dec 25 and Jan 1 Fridays are cancelled, Dec 31 holiday is confirmed, Dec 26 has the holiday session and no Saturday one; no non-cancelled sample session on Main rink overlaps a non-cancelled public session; the Saturday 12:00 sample allocation now starts 17:00; the three series hold defaults.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, then the Calendar and the front page reading the DB (call `ensurePublicSchedule` first, as forms do).
- [ ] **Step 4: Run** the check, `pnpm -s db:rsvp:check`, `pnpm -s db:demo:check --register --fixes`, typecheck, smoke. Expected: all PASS; tab snapshot differs only by moved sample sessions (rule and rebuild).
- [ ] **Step 5: Commit.**

### Task 3: Ticket rules

**Files:** `lib/tickets.ts` (new), `db/tickets-check.ts` (section `rules`)

**Interfaces:**
- Consumes `ensurePublicSchedule`, `soldSql`, `can`, audit pattern from `lib/rsvp.ts`.
- Produces types `Code = "ok" | "notfound" | "invalid" | "soldout" | "closed"`; `Effective = { admissionCents; rentalCents; memberDiscountPct; capacity; overridden: { admission: boolean; rental: boolean; discount: boolean; capacity: boolean } }`; `Counts = { adults: number; under4: number; rentals: number; members: string[] }`.
- Produces:
  - `effective(sessionId): Promise<(Effective & { session: { id; title; day; startMin; endMin; status; endsAt: Date; org: string } }) | null>` — null unless a non-cancelled public session with a series.
  - `isMember(personId, day): Promise<boolean>` — lifecycle_stage 'member', or an active membership entitlement held by the person on that day, or a family membership held by their household or by anyone in their household.
  - `household(viewerId): Promise<{ id; name; member: boolean }[]>` — the viewer, their household members, the minors they're active guardian of (deduped), with `member` for today.
  - `quote(sessionId, counts, viewerId | null): Promise<{ lines: Line[]; totalCents } | "invalid">` — member ids must be in `household(viewer)` and members; viewer null → any member id is invalid.
  - `buy(input: { sessionId; counts; buyerName; buyerEmail; viewerId: string | null }): Promise<{ code: Code; ticket?: string }>` — online; guests need name (1–80 chars) and email (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, ≤ 254); persona buyers default name/email from the person; 1–20 heads; sales close at `endsAt`; inside one transaction lock the session row (`select … for update` on `scheduled_session`), count sold heads on non-void orders, refuse with "soldout" past capacity, insert order and lines with a unique code (retry on conflict).
  - `byCode(code): Promise<TicketView | null>` — session, lines, total, buyer first name, status and times; never the email.
  - `checkIn(viewerId, sessionId, code): Promise<{ result: "ok" | "already" | "void" | "othersession" | "unknown"; ticket?: TicketView }>` — needs `tickets.sell`; normalises the code (trim, uppercase, drop spaces and dashes).
  - `doorSale(viewerId, sessionId, counts, buyerName?): Promise<{ code: Code; ticket?: string }>` — channel door, `soldByPersonId`, checked in at once; guest heads only.
  - `memberLookup(viewerId, sessionId, q: string): Promise<{ id; name; member: boolean; checkedIn: boolean }[]>` — needs `tickets.sell`; q ≥ 2 chars; at most 10.
  - `memberCheckIn(viewerId, sessionId, personId): Promise<{ code: Code; ticket?: string }>` — door order for that member at the member price, checked in, refused if not a member or already checked in for that session.
  - `voidOrder(viewerId, code): Promise<Code>` — `tickets.sell`; only valid (not checked-in) orders; audit `tickets.void`.
  - `headcount(sessionId): Promise<{ sold: number; checkedIn: number; capacity: number; left: number }>`.
  - `deskSessions(viewerId, day): Promise<…[] | null>` — today's public sessions with headcount; null without `tickets.sell`.
  - `seriesList(viewerId)`, `setSeries(viewerId, key, values)`, `setOverride(viewerId, sessionId, values | null)` — `tickets.manage`; integers in range (cents 0–100000, pct 0–100, capacity 1–2000); audit `tickets.series` / `tickets.override` with `changes`; never touch orders.

- [ ] **Step 1: Failing check** section `rules` (throwaway org-local rows, cleaned up): guest buy ok and total = 2×admission + 1×rental; under 4 free; member price for a persona's household member at 50% override, refused for a guest sending member ids and for a non-household person; 21 heads invalid; capacity 3 with two parallel `buy` of 2 → exactly one "soldout" and headcount 2; closed after end; cancelled session notfound; `byCode` has no email; checkIn ok, then "already", other session "othersession", void "void", junk "unknown", non-staff refused; doorSale checked in; memberLookup finds a member, memberCheckIn twice → second invalid; void then seats freed; setSeries changes the next quote but not an earlier order's total; override blank falls back; non-manager refused; audit rows written.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm -s db:tickets:check`, typecheck. Expected: all PASS.
- [ ] **Step 5: Commit.**

### Task 4: Buying online and the ticket page

**Files:** `lib/demo-pass.ts` (new), `app/(public)/tickets/buy/[session]/{page.tsx, BuyForm.tsx, actions.ts}`, `app/(public)/tickets/[code]/page.tsx`, `app/(public)/calendar/page.tsx`, `app/(public)/about/visit/page.tsx`, `app/(public)/public.css`, `package.json` (`qrcode`, `@types/qrcode`)

**Interfaces:**
- Consumes Task 3.
- Produces `hasDemoPass(): Promise<boolean>` — true when the gate is off, else the `rinq_demo` cookie equals `demoToken(demoCredentials())`.
- Calendar: each confirmed future public skate shows "Buy tickets" (`/tickets/buy/<sessionId>`) or "Sold out"; the sub-line and Visit page bullet switch copy by `hasDemoPass()`.
- Buy page: session header, effective prices, counts (skaters, under 4, rentals), member tick boxes when a persona is logged in (from `household`), name and email for guests, live total (client component, `useActionState`); errors: invalid "Check the numbers, name and email.", soldout "Not enough tickets left for that many.", closed "Sales for this session have closed.", notfound "That session isn't selling tickets." On ok, redirect to `/tickets/<code>`.
- Ticket page: QR (SVG from `qrcode.toString(code, { type: "svg" })`) of the code, code in large type, session, lines, total, first name, state badge, the email line; unknown code → "We can't find that ticket."

- [ ] **Step 1: Failing smoke cases** (scratchpad `smoke.sh` section `tickets`): with the demo cookie the Calendar shows "Buy tickets" and "Buy online or at the door"; without any cookie in gate mode `/calendar` shows "no online sales" and `/tickets/buy/<id>` redirects to `/?next=`; buy page loads for a guest and for the parent persona (who sees member prices); `/tickets/NOTACODE1` says "can't find"; `__proto__` and malformed ids 200/404, never 500.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** smoke, typecheck, and a browser walk: a guest buys 2 + 1 rental and sees the ticket with a QR; the parent persona buys for a kid at the member price.
- [ ] **Step 5: Commit.**

### Task 5: Front desk and Club › Tickets

**Files:** `app/desk/{page.tsx, actions.ts, CodeBox.tsx}`, `app/club/tickets/{page.tsx, actions.ts}`, `app/club/page.tsx` (link card for `tickets.manage`), `app/app.css`

**Interfaces:**
- Consumes Task 3.
- Desk: session picker (today's sessions, default current or next), headcount strip (sold · checked in · capacity · left), code box (`autoFocus`, submits on Enter, refocuses after each result), result banner green/amber/red per `checkIn` result with what the order covers, walk-in form (counts and optional name), member search (`?q=`) with "Check in" per member, a list of today's orders for the session with Void on valid ones. Results come back through the URL (`?r=<result>&t=<code>`), read with `Object.hasOwn`.
- Club › Tickets: each series with its four values in a form; under it the next 8 sessions with override inputs (blank = series) and "Clear". Saved notice; errors "Prices must be whole dollars and cents from 0 to 1,000, discount 0–100%, capacity 1–2,000."

- [ ] **Step 1: Failing smoke cases**: staff persona sees "Front desk" tab, desk headcount and "Check in"; parent persona gets 404 on `/desk` and `/club/tickets`; `/desk?r=__proto__` is 200; Club › Tickets shows "Friday night public skating" and "Member discount".
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** smoke, typecheck, and a browser walk as staff: check in the guest's code (green), again (amber), a junk code (red); sell a walk-in; check in a member; void an order; change the Friday price and a session override; the change log shows the sentences.
- [ ] **Step 5: Commit.**

### Task 6: Demo seed and reset, docs

**Files:** `lib/demo-data.ts`, `db/tickets-check.ts` (section `reset`), `README.md`, `db/README.md`, `db/SCHEMA.md`

- [ ] **Step 1: Failing check** section `reset`: after `loadDemo()`: series hold defaults, no overrides; every confirmed public session starting in the next 14 days has demo orders filling 20–60% of capacity (Demo guest, demo, no buyer person, no member lines), online and door both present; each public session that ended in the last 14 days has demo orders all checked in; no order references any person; a second `loadDemo()` gives the same counts; after a guest buy, a void and a series change, `loadDemo()` restores them.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** in the `loadDemo` transaction: delete lines and orders, delete overrides, reset series to `SERIES_DEFAULTS`; after the transaction call `ensurePublicSchedule` per org and seed orders by a hash of (session, n): orders of 1–4 adults, some under 4 and rentals, 70% online, until the session's hashed target share of capacity.
- [ ] **Step 4: Run all checks**: `db:rbac:check` with the snapshot, `db:messages:check`, `db:forms:check`, `db:rsvp:check`, `db:tickets:check`, `db:demo:check --register --fixes`, typecheck, `db:check`, smoke. Expected: all passed.
- [ ] **Step 5: Commit.**
