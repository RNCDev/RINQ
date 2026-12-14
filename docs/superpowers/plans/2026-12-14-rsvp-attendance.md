# RSVP and Attendance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Families answer Going · Maybe · Can't go for every team session, and coaches see the answers, nudge the no-replies, take attendance and see each player's season record.

**Architecture:**
- **Data:** `session_participant` gains answer and attendance fields, each with its own demo flag.
- **Rules:** all of them live in `lib/rsvp.ts` (which sessions, who is expected, who answers, who takes attendance, windows, counts, the nudge, logging).
- **Family screens:** Calendar and Home.
- **Coach screens:** the Teams tab and an attendance sheet page.
- **Demo:** seed and reset in `lib/demo-data.ts`.

**Tech Stack:** Next.js 16.5.1 App Router (read `node_modules/next/dist/docs/` before using a Next API), postgres.js raw SQL, Drizzle schema, drizzle-kit migrations (run on Fly by `release_command`), tsx checks.

**Spec:** `docs/superpowers/specs/2026-12-14-rsvp-attendance-design.md`

## Global Constraints

- **Team session** = `allocation.kind = 'program'` and `status <> 'cancelled'`. Its groups are in `session_eligible_group`.
- **Expected** = active roster (`group_member`, `ends_on` null or ≥ today) of the session's groups.
- **Shared skates:** sign-ups, hosting and the activation rule are unchanged. Calendar sign-up and host counts look only at shared sessions.
- **Answerer:**
  - the person themselves (any age, if they're the one logged in);
  - or a guardian of theirs whose guardianship hasn't ended.
  - Anyone else gets `"notfound"`.
- **Answer window:** answers close at `starts_at`; after that, `"closed"`.
- **Note:** trimmed, at most 140 characters, no NUL. It is visible to answerers and coaches only.
- **Coach** = `team.manage` on one of the session's groups or a group above it (`groupsHeldOn`). Holding it club-wide does not count.
- **Attendance window:** from `starts_at - 30 min` to `ends_at + 7 days`. A save must mark every expected player, else `"invalid"`. It never changes the answer.
- **"11 of 14":** present / (present + absent) over the current season (`currentSeason` from `lib/forms.ts`). Excused is counted separately.
- **Demo flags:** `rsvp_demo` and `attendance_demo`. A real answer clears `rsvp_demo`, and a coach's save clears `attendance_demo` on the rows it writes. Demo data is labelled wherever it shows.
- **Change log:** `audit_event` `attendance.take` per saved sheet, with `{ title, day, present, absent, excused }`. Answers aren't logged.
- **postgres.js:** pass JSON as `${JSON.stringify(x)}::jsonb`; the transaction type is `postgres.TransactionSql<Record<string, never>>`.
- **Checks** run against `rinq_dev` only and clean up what they create.

## Review Focus

- Answering for someone who isn't you or your ward, through a forged person or session id, must return "notfound". An ended guardianship can't answer.
- A coach of another team, or a club-wide `team.manage` holder, must not see notes or take attendance for this team.
- Answers on a team session must not show up as sign-ups anywhere, and shared-skate sign-ups and their activation rule must behave as before.
- A save missing a player, out of the window, or with a mark for someone not expected must be refused without writing anything.
- Malformed ids, unknown answers or marks, and `__proto__` query values must not 500.

---

### Task 1: Schema and shared-skate counts

**Files:** `db/schema/enums.ts` (`rsvpAnswer`, `attendanceMark`), `db/schema/schedule.ts`, `db/migrations/0004_*.sql` (generated), `lib/schedule.ts` (sign-up and host counts look only at shared sessions), `db/rsvp-check.ts` (new; schema section), `package.json` (`db:rsvp:check`)

**Interfaces — Produces:** `session_participant` gains these columns:
- `rsvp rsvp_answer null`, `rsvp_note text`, `rsvp_at`, `rsvp_by_person_id`;
- `attendance attendance_mark null`, `attendance_at`, `attendance_by_person_id`;
- `rsvp_demo boolean default false`, `attendance_demo boolean default false`.

- [ ] **Step 1: Failing checks:**
  - the columns exist;
  - inserting a `participant` row with `rsvp = 'going'` on a team session leaves that session's `signups` from `teamWeek` at 0;
  - a shared session's `signups` still counts `signed_up` rows.
- [ ] **Step 2: Run** `pnpm -s db:rsvp:check schema`. Expected: FAIL.
- [ ] **Step 3: Implement.** Then run `pnpm db:generate && pnpm db:migrate`.
- [ ] **Step 4: Run** `pnpm -s db:rsvp:check schema && RINQ_TABS_SNAPSHOT=… pnpm -s db:rbac:check && pnpm -s typecheck`. Expected: all passed.
- [ ] **Step 5: Commit.**

### Task 2: `lib/rsvp.ts`

**Files:** `lib/rsvp.ts`, `db/rsvp-check.ts` (rules section)

**Interfaces — Produces:**
- **Types:**
  - `type Answer = "going" | "maybe" | "not_going"`
  - `type Mark = "present" | "absent" | "excused"`
  - `type Code = "ok" | "notfound" | "invalid" | "closed"`
- **`myAnswers(viewerId, days = 7)`**:
  - returns `Promise<{ id; title; day; startMin; space; past: boolean; people: { id; name; answer: Answer | null; note: string | null; attendance: Mark | null }[] }[]>`;
  - covers team sessions from now to `days` ahead, plus past ones in the last 7 days that have attendance;
  - includes only people the viewer may answer for who are expected.
- **`answer(viewerId, sessionId, personId, answer, note?): Promise<Code>`**: upserts the `participant` row (`status 'signed_up'` when new), sets the rsvp fields, and sets `rsvp_demo = false`.
- **`teamUpcoming(viewerId, groupId, n = 3)`**:
  - returns null if the viewer isn't a coach of the group;
  - otherwise `Promise<{ id; title; day; startMin; past; open: boolean; taken: boolean; counts: { going; maybe; not_going; none }; demo: boolean; people: { id; name; answer; note; demo }[] }[]>`;
  - covers the next `n` team sessions of the group, plus any session now in its attendance window that isn't taken yet (most recent first, at most 2).
- **`nudge(viewerId, sessionId): Promise<Code | "none">`**: the coach posts in the group's chat via `postMessage` (it returns "none" when everyone has answered). The text names the no-replies by first name and the session's day and title.
- **`sheet(viewerId, sessionId)`**: returns `Promise<null | { id; title; day; startMin; open; taken; rows: { id; name; answer; note; mark: Mark | null; suggested: Mark | null; demo: boolean }[] }>`.
- **`takeAttendance(viewerId, sessionId, marks: Record<string, Mark>): Promise<Code>`**:
  - `marks` must cover every expected id and only those;
  - it writes everything in one transaction plus the audit row.
- **`seasonRecord(groupId)`**: returns `Promise<Map<personId, { present; absent; excused; demo: boolean }>>`, covering the group's team sessions in the current season.

- [ ] **Step 1: Failing checks.** Use a throwaway team, sessions (one tomorrow, one 2 days ago, one shared) and people, with cleanup in `finally`:
  - **Answering:**
    - a guardian answers for their kid, and the kid's own answer works too;
    - an ended guardian and an outsider get "notfound";
    - a non-expected person gets "notfound";
    - a past session returns "closed";
    - a 141-character note or an unknown answer returns "invalid";
    - a shared session returns "notfound";
    - a real answer clears `rsvp_demo`.
  - **Coach views:**
    - `teamUpcoming` shows counts and notes for a team coach and a division coach;
    - a club-wide holder and another team's coach get null.
  - **Nudge:** it posts one chat message naming the no-replies; when everyone has answered it returns "none".
  - **Attendance sheet:**
    - `sheet` suggests present, excused or null from the answers;
    - a save missing a player, or with an extra id, returns "invalid" and writes nothing;
    - out of the window returns "closed";
    - a full save returns "ok", leaves the answer unchanged, clears `attendance_demo` and writes `attendance.take`.
  - **Season record:** counts present, absent and excused.
  - **Bad inputs:** malformed ids and `__proto__` answers return "notfound" or "invalid".
- [ ] **Step 2: Run** `pnpm -s db:rsvp:check rules`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Reuse the minor and guardian logic in the style of `lib/forms.ts`, and `groupsHeldOn` from `lib/rbac.ts`.
- [ ] **Step 4: Run** `pnpm -s db:rsvp:check && pnpm -s typecheck`. Expected: all passed.
- [ ] **Step 5: Commit.**

### Task 3: Family screens

**Files:** `app/schedule/rsvp-actions.ts` (`answerAction`; redirects back with `RedirectType.replace` and `?rsvp=` codes), `app/schedule/Answers.tsx` (server component: per session, per person, three buttons plus a note field), `app/schedule/page.tsx` (an "Are you coming?" section on My week), `app/home/page.tsx` (an insight for the next team session within 7 days needing an answer), `app/app.css`; smoke.

- [ ] **Step 1: Smoke cases** (fail first):
  - **Parent:**
    - `/schedule` shows "Are you coming?" and "Can't go";
    - Home shows "Are you coming";
    - `/schedule?rsvp=__proto__` returns 200.
  - **Calendar counts:** no sign-up count appears on team sessions in the rink view.
- [ ] **Step 2: Run smoke.** Expected: FAIL.
- [ ] **Step 3: Build.**
  - Buttons show the current answer as pressed (`aria-pressed`).
  - After the start, show "Answers closed".
  - Past sessions with attendance show "Marked present / absent / excused".
- [ ] **Step 4: Run smoke, then a browser walk:** the parent answers Going for one kid and Can't go with a note for the other; the answers stick after a reload.
- [ ] **Step 5: Commit.**

### Task 4: Coach screens and change log

**Files:** `app/teams/page.tsx` (an "Who's coming" panel per upcoming session with counts, demo labels, a list, the nudge button and a "Take attendance" link; an "Attended" roster column from `seasonRecord`), `app/teams/attendance/[session]/page.tsx` plus `actions.ts` (the sheet: radio per player, defaults from `suggested`, save; errors via `?error=` with `Object.hasOwn`), `lib/roles-admin.ts` (`describe` for `attendance.take`), `db/rsvp-check.ts` (describe section); smoke.

- [ ] **Step 1: Failing checks:**
  - `describe` for `attendance.take` reads "took attendance for “18U AA practice” on Dec 13 (15 present, 2 absent, 1 excused)".
  - Smoke:
    - the manager's `/teams` shows "Who's coming", "no reply" and an "Attended" header;
    - `/teams/attendance/not-a-uuid` and the parent's `/teams/attendance/<their kid's session>` show "isn't a session you take attendance for";
    - `?error=__proto__` returns 200.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Build** per the spec.
- [ ] **Step 4: Run the checks, smoke, and a browser walk:**
  - the coach of the parent's kid's team sees the parent's answers and note;
  - they nudge, and the chat shows the message;
  - they take attendance for a session in the window, and the roster column and the change log update.
- [ ] **Step 5: Commit.**

### Task 5: Demo seed and reset, docs

**Files:** `lib/demo-data.ts`, `db/rsvp-check.ts` (reset section), `README.md`, `db/README.md`, `db/SCHEMA.md` (regenerate)

- [ ] **Step 1: Failing check:**
  - after `loadDemo()`:
    - about 70% (60–80%) of expected (person, session) pairs for team sessions in the next 14 days have `rsvp` with `rsvp_demo` and no note;
    - about 90% (80–97%) of past team sessions in the last 30 days are taken, for all of their expected players, with `attendance_demo`;
    - the persona households have no demo answers;
    - shared-skate rows are unchanged;
  - after answering and taking attendance, a second `loadDemo()` restores the same counts.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Inside the transaction, null the rsvp and attendance fields on all rows, and delete team-session `participant` rows that exist only for answers (no `checked_in_at`, no entitlement).
  - Then seed by a hash of `(person_id, session_id)`.
- [ ] **Step 4: Run all checks:**
  - `db:rbac:check` with the snapshot;
  - `db:messages:check`, `db:forms:check`, `db:rsvp:check`, `db:demo:check --register --fixes`;
  - `typecheck`, `lint`, `db:check`;
  - smoke.

  Expected: all passed.
- [ ] **Step 5: Commit.**
