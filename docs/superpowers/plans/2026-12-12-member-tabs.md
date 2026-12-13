# Member tabs and persona dashboards: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members get the tabs Home, Calendar, Register and Account, plus Teams for managers and coaches and Club for staff and the board. Each persona's Home reflects their role. Register and Account run on a synthetic demo catalog and account history.

**Architecture:** These are Next 16 App Router server pages under `app/`.
- Read models go in `lib/` and use raw SQL through `sqlClient`, as `lib/queries.ts` does.
- Writes are server actions next to each page.
- An idempotent loader, `db/demo-commerce.ts`, fills offering, price, charge and payment rows, and households for personas that have none. Every row it makes is marked so it can delete and reload them.

**Tech stack:** Next.js 16.5 (read `node_modules/next/dist/docs/` before using a Next API), Drizzle with postgres-js, the design system's `rq-*` classes, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-12-member-tabs-design.md`

## Global constraints

- Demo markers:
  - offerings: `details->>'demo' = 'true'`
  - charges: `channel = 'demo'`
  - payments: `processor_ref like 'demo%'`
  - households and billing accounts the loader creates: names end in ` (demo)`
- Never commit real names. Personas come from `lib/personas.ts` (data/private or the `RINQ_PERSONAS` secret).
- The Calendar tab links to `/schedule`. `/calendar` is the public page.
- Every action that touches money or messages tells the user on screen that nothing is charged or sent.
- There is no unit-test runner in the repo, and none is added (YAGNI). Each task is verified by:
  - `pnpm -s typecheck`
  - the persona smoke script, `/private/tmp/claude-501/s/319223529409/scratchpad/smoke.sh`, which curls each page as each persona and greps for the expected text
  - a Playwright screenshot where layout matters

## Review focus

1. **Registering the same person twice for one program:** the second attempt says they're already registered and adds no second charge.
2. **A program that is full:** it shows "Full" and refuses to register, even when the form is posted directly.
3. **Registering a person outside your household:** a forged `personId` is rejected.
4. **Running `pnpm db:demo` twice:** the same row counts, nothing duplicated, and real (non-demo) rows untouched.
5. **A persona with no household, no teams or no hats:** each tab renders a clear empty state, never a crash or a blank page.

Each of these has a check in the smoke script for its task.

---

### Task 1: Demo catalog and account loader

**Files:**
- Create: `db/demo-commerce.ts`
- Modify: `package.json` (add a script, `"db:demo": "tsx db/demo-commerce.ts"`), `db/README.md` (one line)

**Interfaces:**
- Produces:
  - DB rows that later tasks read
  - `DEMO_SEASON_NAME` (the existing season `2026–27`)
- Catalog: kind `program_registration`, with capacity, `details: { demo: true, ages, closes: "YYYY-MM-DD", weekday, time }`, and one price each with audience null:
  - Snowplow Sam: $195, capacity 24
  - Youth Basic Skills: $225, capacity 30
  - Hockey Basic Skills: $240, capacity 30
  - Pre-Freeskate / Freeskate: $260, capacity 16
  - Adult Lessons: $210, capacity 20
  - Learn to Play Hockey: $180, capacity 40, closes in 5 days, so one program shows "closing soon"
  - Spring & Summer Hockey: $425, capacity 60
- Memberships (kind `membership`):
  - Family membership 2026–27: $950
  - Individual membership 2026–27: $575

- [ ] Step 1: Write the loader.
  - It refuses to run unless `assertDevDatabase()` passes, or `RINQ_DEMO_DB_OK` names the current database.
  - It deletes demo rows, children first: charges, payments, entitlements on demo offerings, prices, offerings, then demo billing accounts and households.
  - For each persona with a person id, it makes sure there is a household and billing account (creating `"<Last> household (demo)"` if missing, with the persona as an adult member).
  - Charges for each persona account: last month's membership, two snack bar charges, one pro-shop charge. There is one succeeded `card` payment covering the membership, so each persona carries a small balance.
  - Fill rate: 3 to 8 placeholder entitlements per program, held by random existing non-persona people, active. Learn to Play gets filled to capacity − 1 so it is nearly full. Fills are deterministic, not random per run (order by person id).
- [ ] Step 2: Run `pnpm db:demo` twice, then `select count(*) from offering, charge, payment, entitlement`. Expected: identical counts after each run, and `pnpm db:accept` still passes.
- [ ] Step 3: Commit: "Demo catalog and house-account history loader".

### Task 2: Commerce read models and register/pay actions

**Files:**
- Create: `lib/commerce.ts`, `app/register/actions.ts`, `app/account/actions.ts`

**Interfaces:**
- Consumes: Task 1 rows.
- Produces:
  - `catalog(orgId: string, personId: string): Promise<Program[]>`, where `Program = { id, name, kind, description, ages, closes: string|null, priceCents, capacity: number|null, taken: number, registered: { personId, firstName }[] }`. `registered` lists people in my households.
  - `eligiblePeople(personId): Promise<{ id, firstName, lastName }[]>`: me plus my household members.
  - `accountDetail(personId): Promise<{ account: { id, name, standing, balanceCents } | null, lines: Line[], members: { id, firstName, lastName, relationship }[] }>`, where `Line = { at: Date, kind: "charge"|"payment", description, person: string|null, amountCents }`. It returns the latest 25 lines, newest first.
  - `register(formData)` (server action, fields `offeringId` and `personId`):
    - validates that the person is in `eligiblePeople`, the offering is active, it isn't full and they aren't already registered
    - inserts an entitlement (holderPersonId, billingAccountId, status `active`) and a charge (`channel 'demo'`, offering, entitlement, person)
    - redirects to `/register?done=<offeringId>&who=<personId>`, or `?error=full|already|who`
  - `payBalance()` (server action): inserts a succeeded `card` payment for the balance (`processor_ref 'demo-pay'`), then redirects to `/account?paid=1`. It does nothing when the balance is ≤ 0.
- [ ] Step 1: Implement. Wrap the register checks and inserts in one `sql.begin` transaction, re-counting `taken` inside it.
- [ ] Step 2: Run `pnpm -s typecheck` and expect no errors.
- [ ] Step 3: Commit, folded together with Task 4 if both land together.

### Task 3: Tabs in the AppBar

**Files:**
- Create: `lib/nav.ts`
- Modify: `app/AppBar.tsx`, plus the callers `app/home/page.tsx`, `app/schedule/page.tsx` and `app/login/page.tsx`

**Interfaces:**
- Produces:
  - `type Tab = "home" | "schedule" | "register" | "account" | "teams" | "club"`
  - `tabsFor(personId: string): Promise<Tab[]>`: Teams if `managedTeams` is non-empty; Club if any hat tier is `governance` or `staff`.
- Change `AppBar` to take `tabs?: Tab[]`. When `tabs` is missing it computes them with `tabsFor(who.id)` (AppBar becomes async, and `who` needs `id`).
- Labels: Home, Calendar (href `/schedule`), Register, Account, Teams, Club. `current` is the active tab.
- [ ] Step 1: Implement and update the callers. Change `Current` to `Tab | "login" | "signup"`.
- [ ] Step 2: Smoke check. As Brian, the tabs are Home Calendar Register Account Teams. As Jon, Home Calendar Register Account Club. As Bernie, Home Calendar Register Account Teams.
- [ ] Step 3: Commit.

### Task 4: Register page

**Files:**
- Create: `app/register/page.tsx`

- Content:
  - PageHead: "Register", with the sub "Programs for the 2026–27 season. Demo prices: nothing is charged; the fee goes on your house account."
  - A card per program: name, ages, price, spots left (or a "Full" badge), "Closes <date>" with a warn badge when that is within 7 days, and who in the household is already registered.
  - The form: a person `<select>` from `eligiblePeople` and a Register button, disabled when full.
  - Insights:
    - `done`: "<First> is registered for <program>. $X added to your house account.", with a link to Account
    - `error`: friendly text for each code
- Memberships go in a separate section below the programs.
- [ ] Step 1: Implement.
- [ ] Step 2: Smoke check. As Brian, register a kid for Youth Basic Skills: the page shows the confirmation and Account shows the new charge. Posting the same pair again gives `error=already`, and the charge count is unchanged (review focus 1). Posting for Learn to Play until full gives `error=full` (2). Posting a `personId` from outside the household gives `error=who` (3).
- [ ] Step 3: Commit: "Register tab".

### Task 5: Account page

**Files:**
- Create: `app/account/page.tsx`

- Content:
  - a balance card with the standing badge and a "Pay $X now" button (posts `payBalance`; the note says "Demo: no card is charged")
  - an activity table (date, description, who, amount, with payments shown as negative and in green)
  - a household list
  - empty state: "No house account yet."
- [ ] Step 1: Implement.
- [ ] Step 2: Smoke check. As Brian, the balance is shown. After posting `payBalance`, the balance reads $0.00 and a payment line appears.
- [ ] Step 3: Commit: "Account tab".

### Task 6: Teams page

**Files:**
- Create: `app/teams/page.tsx`
- Modify: `lib/queries.ts` (add `roster(teamId)`)

**Interfaces:**
- Produces: `roster(teamId: string): Promise<{ id, name, jersey: string|null, position: string|null, minor: boolean, guardians: string|null }[]>`
- Content:
  - a segmented picker across `managedTeams` (`?team=`), then the roster table with a "No guardian" warn badge for minors who have none
  - the next 5 sessions from `teamWeek` (this week and next) with host counts, linking to `/schedule?view=team&team=`
  - a "Message the team" card with a textarea and Send. Send is disabled, with the note "Demo: messages aren't sent."
- If the person manages no teams, redirect to `/home`.
- [ ] Step 1: Implement.
- [ ] Step 2: Smoke check. Brian sees 14U AA (Williams) with players. Bernie sees two teams. Jon gets a 307 to /home.
- [ ] Step 3: Commit: "Teams tab".

### Task 7: Club page

**Files:**
- Create: `app/club/page.tsx`
- Modify: `lib/queries.ts` (add `searchPeople(orgId, q)`)

**Interfaces:**
- Produces: `searchPeople(orgId: string, q: string): Promise<{ id, name, age: number|null, teams: string|null, household: string|null }[]>`. It matches first, last or preferred name (case-insensitive) and returns at most 25.
- Content:
  - stats (move the `clubStats` grid here)
  - people search (a GET form with `?q=`)
  - a divisions table (moved from Home)
  - an insight for minors without a guardian
  - a "See the whole rink" button linking to `/schedule?view=rink`
  - a section for demo-account balances: count and total of accounts with a positive balance
- If the person has no staff or governance hat, redirect to `/home`.
- [ ] Step 1: Implement.
- [ ] Step 2: Smoke check. As Jon, `?q=jon` lists results. Bernie gets a 307 to /home.
- [ ] Step 3: Commit: "Club tab".

### Task 8: Persona Home and log-in-as hints

**Files:**
- Modify: `app/home/page.tsx`, `app/login/page.tsx`

- Home keeps the current insights (next ice, at-risk skate, new account).
- It adds a needs-action strip:
  - balance due, linking to `/account`
  - a program closing within 7 days that nobody in the household is registered for, linking to `/register`
  - minors without a guardian (staff), linking to `/club`
- It adds a "Try this" card chosen by role, first match wins:
  - staff/governance: "Open Club and look someone up", linking to `/club`
  - manages a team: "Check your roster on Teams", linking to `/teams`
  - has kids: "Sign a kid up on Register", linking to `/register`
  - otherwise: "See your week on Calendar"
- The club stats and divisions move to Club. Home keeps a small "Today on the rink" list for staff, from `teamWeek` today.
- On the log-in page, under each persona's blurb, add one hint line derived from that persona's hats with the same rule. That means computing `hats` and `managedTeams` per persona id there.
- [ ] Step 1: Implement.
- [ ] Step 2: Smoke check. Each persona's Home shows its own "Try this" text. Screenshots of all three Homes look right.
- [ ] Step 3: Commit: "Persona Home and log-in hints".

### Task 9: Whole-flow check, docs, deploy prep

- [ ] Run the full smoke script for every persona and every tab, including the empty-state check (review focus 5) with a persona that has no hats: the signup flow creates one.
- [ ] Update `README.md` with the tabs and `pnpm db:demo`, and note that the live database needs `pnpm db:demo` run once with the production `DATABASE_URL`. That is the user's call; ask before running it.
- [ ] Commit locally. Push only when the user says so.
