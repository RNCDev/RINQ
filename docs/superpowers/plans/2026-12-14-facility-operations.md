# Facility Operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Facility tab with both floors in isometric 3D, work orders anyone can report, closures that cancel sessions, refund tickets and message families once, plant equipment with readings and maintenance, and automatic locker room assignment.

**Architecture:** Rules are pure in `lib/facility.ts` (which sessions a closure hits, room state, locker assignment, reading flags, maintenance due, message text). `lib/facility-data.ts` applies them: `ensureFacility` creates rooms and equipment idempotently (like `ensurePublicSchedule`), `createClosure` applies in one transaction, and `facilityCatchUp` (on page view, like billing) assigns locker rooms and opens due maintenance work orders. Office messages move to a shared `lib/office.ts`.

**Tech Stack:** Next.js 16.5 App Router, postgres.js raw SQL, Drizzle schema + drizzle-kit migrations, CSS 3D transforms, tsx check scripts.

**Spec:** docs/superpowers/specs/2026-12-14-facility-operations-design.md

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before using a Next API (AGENTS.md).
- Raw SQL via `sqlClient as sql` from `@/db/client`; schema in `db/schema/*.ts`; migration via `pnpm db:generate --name facility` then a hand-appended data step; `pnpm -s db:diagram` and `pnpm -s db:check` after.
- CSS 3D only; no 3D or canvas library.
- Copy: plain words, sentence case, as in the rest of the app. Guests: "In the real system this would also be emailed."
- No real names in commits or seeded data beyond what the seed already uses.
- Every change a person makes is logged to `audit_event` with a `describe()` sentence in `lib/roles-admin.ts`.
- Checks: `db/facility-check.ts`, `pnpm -s db:facility:check [schema|rules|data|reset]`; smoke in the scratchpad.
- Local rinq_dev is seed-only: tickets(1), forms(1), rsvp(3), demo(1) check failures are pre-existing.

## Review Focus

- A closure over a session that has a checked-in or already-void ticket: those orders are left alone; only valid, unused orders are voided (data test `closure-tickets`).
- A person who is on two cancelled sessions (a player and a ticket holder, or a guardian of two kids): one message listing both (data test `closure-one-message`).
- Closing one rink half: sessions on that half and whole-rink sessions are cancelled; the other half's sessions are not (rules test `affected-half`).
- A member without "Manage the facility" posting to the closure, layout, status or reading actions directly: refused, nothing changes (data test `refused`).
- Two catch-ups at once (two tabs on /facility): one set of locker assignments and one maintenance work order (data test `catchup-concurrent`).

---

### Task 1: Schema, permissions and roles

**Files:**
- Create: `db/schema/operations.ts` (export from `db/schema/index.ts`), `db/facility-check.ts`, migration `db/migrations/0008_facility.sql`
- Modify: `lib/permissions.ts`, `lib/roles-defaults.ts`, `lib/roles-admin.ts`, `package.json` (`"db:facility:check": "tsx db/facility-check.ts"`), `db/rbac-check.ts` (pinned admin permission list), `db/diagram.ts` (an "Operations" area), `db/SCHEMA.md`

**Interfaces:**
- Produces tables (all with `id`, `organizationId`, `createdAt`):
  - `equipment`: spaceId→space, name, kind text ("resurfacer" | "compressor" | "other"), readings jsonb `{ [key]: { label, unit, min, max } }`.
  - `equipment_reading`: equipmentId, key text, value numeric(10,2), takenAt, takenByPersonId (nullable). Index (equipmentId, key, takenAt).
  - `maintenance_plan`: equipmentId, title, everyDays int null, everyHours int null, lastDoneAt timestamptz, lastDoneHours numeric null. Check one of everyDays/everyHours set.
  - `work_order`: number int (unique per org), spaceId, equipmentId null, maintenancePlanId null, title, description, priority text ("low" | "normal" | "urgent"), status text ("open" | "assigned" | "waiting" | "done" | "cancelled"), assigneePersonId null, assigneeCompany text null, costCents int null, reporterPersonId null, doneAt null, updatedAt.
  - `work_order_note`: workOrderId, authorPersonId, body.
  - `closure`: spaceId, startsAt, endsAt null, reason, workOrderId null, createdByPersonId null, endedByPersonId null.
  - `locker_assignment`: sessionId→scheduled_session, spaceId (a locker room), groupId null, label text (team name or "Visiting team"), startsAt, endsAt, source text ("auto" | "manual"). Unique (sessionId, spaceId).
- Permissions: `facility.view` "See the facility" ("The Facility tab: both floors, rooms, work orders and closures."), `facility.manage` "Manage the facility" ("Edit the layout, run work orders, log readings, close rooms and the rink, and change locker rooms."). Both `scopable: false`.
- Defaults: `club_admin` + both; `club_staff` + `facility.view`; `front_desk` + `facility.view`; new role key `facilities`, name "Facilities", tier "staff", both permissions, created by `ensureDefaultRoles` when missing (like Club admin, not system).
- `describe()` cases: `facility.layout` → "Moved {n} rooms on the floor plan"; `facility.closure` → "{space} closed {when}: {reason}"; `facility.closure_end` → "{space} reopened"; `facility.work_order` → "Work order #{number} {what}" (what: "reported", "assigned to X", "marked done", …); `facility.reading` → "{equipment}: {label} {value} {unit}"; `facility.locker` → "{room} given to {label} for {session}".

- [ ] **Step 1: Failing check, section `schema`:** each table exists with the columns above (query `information_schema.columns`); `PERMISSION_KEYS` includes both keys; after `ensureDefaultRoles(org)` a role keyed `facilities` exists with both permissions; `describe({action:"facility.closure", after:{space:"Main rink", when:"Sat Dec 20, 9 am–5 pm", reason:"Resurfacer repair"}})` === "Main rink closed Sat Dec 20, 9 am–5 pm: Resurfacer repair".
- [ ] **Step 2: Run** `pnpm -s db:facility:check schema`. Expected: FAIL (tables missing).
- [ ] **Step 3: Implement** schema, `pnpm db:generate --name facility`, append the data step granting `club_admin` both and `club_staff`/`front_desk` `facility.view` (same shape as 0006), `pnpm db:migrate`, permissions, defaults, describe, diagram.
- [ ] **Step 4: Run** `pnpm -s db:facility:check schema && pnpm -s db:rbac:check && pnpm -s db:check && pnpm -s typecheck`. Expected: all passed.
- [ ] **Step 5: Commit** "Facility: schema, permissions, Facilities role".

### Task 2: Pure rules (`lib/facility.ts`)

**Files:** Create `lib/facility.ts`; Test: `db/facility-check.ts` section `rules`.

**Interfaces:**
- Produces:
  - `type Space = { id: string; parentId: string | null; name: string; type: string; womens?: boolean }`
  - `type Sess = { id: string; spaceId: string; startsAt: Date; endsAt: Date; status: string; groups: string[] }`
  - `closedSpaces(spaces: Space[], spaceId: string): Set<string>` — the space and its children.
  - `affected(spaces: Space[], sessions: Sess[], c: { spaceId: string; startsAt: Date; endsAt: Date | null }, now: Date): Sess[]` — not cancelled, not ended by `now`, overlapping the window (open end = forever), on a closed space **or on the parent of the closed space** (half closure hits whole-rink sessions).
  - `roomState(input: { closedNow: boolean; openWorkOrders: number; flagged: boolean; inUse: boolean }): "closed" | "work" | "busy" | "ok"` in that precedence.
  - `readingFlag(value: number, r: { min: number; max: number }): boolean` — true outside [min, max].
  - `maintenanceDue(p: { everyDays: number | null; everyHours: number | null; lastDoneAt: Date; lastDoneHours: number | null }, now: Date, hoursNow: number | null): boolean`.
  - `assignLockers(sessions: { id: string; startsAt: Date; endsAt: Date; groups: { id: string; name: string }[]; kind: string }[], rooms: Space[], taken: { spaceId: string; startsAt: Date; endsAt: Date }[]): { sessionId: string; spaceId: string; groupId: string | null; label: string; startsAt: Date; endsAt: Date }[]` — one room per owning group, window = session −30 min to +15 min, none for kind "public"; contract sessions (no groups) get one labelled with the session title; general rooms first in name order, women's last; skip when no room is free; never double-book a room.
  - `closureWhen(startsAt: Date, endsAt: Date | null, tz: string): string` — "Sat Dec 20, 9 am–5 pm", "Dec 20–22", or "from Sat Dec 20, until further notice".
  - `closureMessage(o: { space: string; when: string; reason: string; sessions: { title: string; when: string; refundCents: number | null }[] }): string` — "The {space} is closed {when}: {reason}. Cancelled for you: {title} {when} (your ${x} ticket is refunded), …." For a locker room move: `lockerMoveMessage(o: { session: string; from: string; to: string | null })` — "{session}: your locker room is now {to} ({from} is closed)." or "… has no locker room ({from} is closed)."

- [ ] **Step 1: Failing tests** (section `rules`), names and assertions:
  - `affected-window`: sessions at 8–9 (ended), 10–11, 18–19, next day; closure 9:30–17:00 → only 10–11.
  - `affected-open`: open end → every future, not cancelled session on the space.
  - `affected-half`: close east half → sessions on east half and on Main rink, not west half.
  - `affected-whole`: close Main rink → both halves' sessions too.
  - `room-state`: precedence closed > work > busy > ok.
  - `reading-flag`: 15.9 with {min:16,max:20} → true; 18 → false.
  - `maintenance`: everyHours 200, lastDoneHours 1000, hoursNow 1201 → due; 1100 → not; everyDays 365, lastDone 366 days ago → due.
  - `lockers`: two teams at 18:00 → two different general rooms; a third session overlapping the window (17:45 start) can't take either; women's rooms used only after general rooms run out; public → none; taken rooms respected.
  - `closure-when` and `closure-message`: exact strings for a one-day window, open-ended, and a ticket refund of 2400 cents ("your $24.00 ticket is refunded").
- [ ] **Step 2: Run** `pnpm -s db:facility:check rules`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `lib/facility.ts`.
- [ ] **Step 4: Run** same. Expected: all passed.
- [ ] **Step 5: Commit** "Facility rules: closures, room state, lockers, readings, maintenance".

### Task 3: Data layer (`lib/office.ts`, `lib/facility-data.ts`)

**Files:** Create `lib/office.ts`, `lib/facility-data.ts`; Modify `lib/billing-data.ts` (use `officeMessage`), `lib/public-skating.ts` and `db/sample-schedule.ts` (skip closed windows); Test: section `data`.

**Interfaces:**
- Consumes: Task 2's functions; Task 1's tables.
- Produces:
  - `officeMessage(tx, org: string, personId: string, body: string, at?: postgres.Fragment): Promise<void>` — creates the office conversation if missing, inserts `as_office` message at `least(now(), at)` (or now).
  - `ROOMS: { name, type, floor: 1 | 2, x, y, w, h, guess?, planned?, womens?, capacity? }[]` — the spec's room list at the v3 mockup's coordinates (625 × 348 grid); "More LRs?" becomes Locker rooms 3, 4 and Women's locker rooms 1, 2 (guessed). "Locker room A" is renamed "Locker room 106".
  - `ensureFacility(org: string): Promise<void>` — idempotent by name: space types, rooms with `attributes`, equipment (Zamboni: engine hours; Compressor 1 and 2: brine supply °F 14–18, brine return °F 16–21, oil pressure psi 30–60; ice surface °F 22–26 on Compressor 1) and maintenance plans (Zamboni service every 200 hours; annual refrigeration service every 365 days). Never moves a room that already has a position.
  - `facilityCatchUp(org: string): Promise<void>` — under `pg_advisory_xact_lock(hashtext('facility:'||org))` on its own transaction only: locker assignments for sessions in the next 14 days with none (`assignLockers`); open one work order per due maintenance plan that has no open one (reporter null, priority normal, logged with actor null).
  - `facilityView(viewerId: string, roomId?: string): Promise<FacilityView | null>` — null without `facility.view`. `FacilityView = { rooms: (Room & { state })[]; canManage: boolean; panel: RoomPanel | null; openWorkOrders: number }`; `RoomPanel = { room; today: { title; when; kind: "session" | "locker" }[]; workOrders; closures; equipment: { id, name, readings: { key, label, unit, value, at, flagged }[] }[] }`.
  - `reportProblem(viewerId: string, input: { spaceId: string; title: string; description: string }): Promise<{ number: number } | "invalid">` — any signed-in person; title 1–120 chars.
  - `updateWorkOrder(viewerId, number: number, change: { status?; priority?; assigneePersonId?; assigneeCompany?; costCents?; note? }): Promise<"ok" | "notfound" | "invalid">` — `facility.manage`; "done" sets doneAt, messages the reporter "Work order #{n} ({title}) is done. Thanks for reporting it."; a done maintenance work order updates its plan's lastDoneAt/lastDoneHours.
  - `workOrders(viewerId): Promise<WorkOrderRow[] | null>` (manage: all; else null) and `myReports(personId): Promise<WorkOrderRow[]>`; `workOrder(viewerId, number): Promise<WorkOrderDetail | null>` (manage or reporter).
  - `createClosure(viewerId: string, input: { spaceId: string; startsAt: Date; endsAt: Date | null; reason: string; workOrderNumber?: number }): Promise<{ id: string; cancelled: number; refunded: number; messaged: number } | "notfound" | "invalid">` — `facility.manage`; one transaction: insert closure; `affected()` sessions → cancelled with `cancelled_reason` = reason; their `valid` and not checked-in `ticket_order`s → void (voided_by = viewer); recipients = eligible and owning groups' members, guardians of minors among them (`guardianship` with `receives_messages` and no `ended_at`), session participants, member ticket buyers; one `officeMessage` per person (`closureMessage`, their sessions only); locker room closure: move overlapping assignments with `assignLockers` against the other rooms, message the group's `team.manage` holders (`lockerMoveMessage`); audit `facility.closure`.
  - `endClosure(viewerId, closureId, at: Date): Promise<"ok" | "notfound">` — sets endsAt (never earlier than startsAt); audit.
  - `logReading(viewerId, equipmentId, key, value: number): Promise<"ok" | "notfound" | "invalid">` — key must be in the equipment's readings.
  - `saveLayout(viewerId, rooms: { id; x; y; w; h; name? }[]): Promise<"ok" | "notfound" | "invalid">` — clamps to the grid, clears `guess` on moved or renamed rooms, one audit row.
  - `setLocker(viewerId, sessionId, spaceId, label): Promise<"ok" | "notfound" | "taken">`.

- [ ] **Step 1: Failing tests** (section `data`, throwaway rows tagged "Facility Check", cleaned up):
  - `ensure-idempotent`: twice → same room count; a moved room keeps its position.
  - `closure-cancels`: a session inside the window is cancelled with the reason; one outside is not.
  - `closure-tickets`: valid order → void; checked-in and already-void orders unchanged; accounting sees the void (`ticket_order.status = 'void'`).
  - `closure-one-message`: a guardian of two kids on two cancelled sessions gets exactly one message naming both; a member on no affected session gets none; the guest buyer gets none.
  - `closure-open`: open-ended closure cancels a session 30 days out.
  - `locker-move`: closing a locker room moves its assignment to another room and messages the coach.
  - `refused`: a persona without `facility.manage` → createClosure/saveLayout/updateWorkOrder/logReading return "notfound" and change nothing.
  - `report`: any persona can report; number increments; myReports lists it; done → reporter gets the message.
  - `maintenance`: a plan past due → facilityCatchUp opens one work order; again → still one.
  - `catchup-concurrent`: `Promise.all` of 8 `facilityCatchUp` → finishes in < 15 s; assignment and work order counts equal to a single run.
  - `reading`: out-of-range reading flags the room (`state === "work"`).
  - `generators-skip`: with a closure over a day, `ensurePublicSchedule`-style insert creates nothing inside it (check through the shared SQL predicate `notClosed(spaceIdExpr, startsExpr, endsExpr)` exported from facility-data).
- [ ] **Step 2: Run** `pnpm -s db:facility:check data`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement**; switch `lib/billing-data.ts` to `officeMessage` (its checks must still pass).
- [ ] **Step 4: Run** `pnpm -s db:facility:check && pnpm -s db:billing:check && pnpm -s typecheck`. Expected: all passed.
- [ ] **Step 5: Commit** "Facility data: closures, work orders, readings, lockers, layout".

### Task 4: Pages

**Files:** Modify `lib/nav.ts` (Tab "facility", label "Facility", shown with `facility.view`), `app/AppBar.tsx` if needed, `lib/schedule.ts` (`CalSession.locker: string | null`), `app/schedule/page.tsx`, `app/teams/*`, `app/home/page.tsx`, `app/account/page.tsx` ("Your reports"), `app/app.css`; Create `app/facility/page.tsx`, `app/facility/FloorPlan.tsx` (client), `app/facility/actions.ts`, `app/facility/work-orders/page.tsx`, `app/facility/work-orders/[number]/page.tsx`, `app/facility/report/page.tsx`.

**Interfaces:** Consumes Task 3's functions. FloorPlan props: `{ rooms: { id; name; floor; x; y; w; h; state; guess; planned }[]; selected: string | null; canEdit: boolean }`; clicking a room navigates to `?room=<id>`; Edit layout posts `saveLayout` via a server action with the changed rooms.

- Facility page: `facilityCatchUp` first; PageHead eyebrow "{club} · Facility", title "The building"; legend; two floors side by side (isometric, `rotateX(58deg) rotateZ(-38deg)`, rink as ice stripes, guessed rooms dashed, planned hatched); the room panel at the side; "Report a problem" form on every panel; manage-only: log a reading, close this room (start, end or "until further notice", reason, work order), end a closure, change a locker room. Without `facility.view` → 404.
- Work orders list (manage) and detail (manage or reporter): status, priority, assignee, cost, notes, "Close the room for this" (manage).
- Report page `/facility/report` for anyone: room picker of every drawn room, title, description; then "Thanks: work order #{n}." Account shows "Your reports" with statuses and links Home to the report page ("Something broken? Report it").
- Schedule, Home and Teams show "Locker room {name}" on a session with an assignment for the viewer's team; cancelled sessions already show their reason.

- [ ] **Step 1: Failing smoke** (scratchpad `facility-smoke.sh`): admin `/facility` 200 with "The building", "Ice level", "Second floor", "Zamboni room", "Edit layout"; `/facility?room=<zamboni id>` shows "Out of service" after reset; a parent persona gets 404 on `/facility` and 200 on `/facility/report`; the Facility tab link appears for admin only; work orders list shows "#41"; Account shows "Your reports" for the persona who reported #42; the schedule shows the Saturday sessions as cancelled with the reason; a coach persona sees "Locker room" on Home.
- [ ] **Step 2: Run** smoke. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** smoke, typecheck, build. Expected: all PASS (persona-dependent lines after Task 5's reset if needed; ledger it).
- [ ] **Step 5: Commit** "Facility tab: building view, work orders, closures, report a problem".

### Task 5: Demo reset, docs, full checks

**Files:** Modify `lib/demo-data.ts`, `db/facility-check.ts` (section `reset`), `README.md`, `db/README.md`.

- Reset (after sessions exist, before `seedMessages`' catch-ups finish): delete locker_assignment, closure, work_order_note, work_order, equipment_reading, maintenance_plan, equipment (in FK order); `ensureFacility`; 14 days of readings twice a day (compressor 2's latest oil pressure 24 psi, below range); work orders #41 "Zamboni: hydraulic leak" urgent, waiting, company "Ice equipment service", room Zamboni room, equipment Zamboni; #42 "Women's room sink leaking" open, reported by persona 1; #40 "Replace lobby light" done last week, cost $85; closure of Main rink next Saturday 9 am–5 pm, reason "the ice resurfacer is being repaired", work order #41, created by the club admin (applied through `createClosure`, so tickets are refunded and families messaged); Zamboni engine hours so its 200-hour service is 10 hours away; `facilityCatchUp`.
- [ ] **Step 1: Failing check** section `reset`: after `loadDemo()`: Zamboni room state "closed" only during the closure (state now "work"), mechanical room "work"; #41, #42, #40 exist; Saturday's sessions on the rink cancelled; at least one ticket order voided by the closure (if any existed); at least one persona has the closure message; locker assignments exist for the next week; a second `loadDemo()` gives the same counts.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, docs: README bullet "Facility"; db/README rows for the operations tables; Change log row mentions facility actions.
- [ ] **Step 4: Run all checks**: facility, billing, accounting, rbac, messages, tickets, forms, rsvp, demo; typecheck; `db:check`; build; facility, billing and accounting smokes. Expected: all passed except the four pre-existing seed-only failures.
- [ ] **Step 5: Commit** "Demo: the building, a broken Zamboni closing Saturday, readings and work orders".
