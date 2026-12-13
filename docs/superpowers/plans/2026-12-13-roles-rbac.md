# Roles and permissions (scoped RBAC) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace tier-name access checks with scoped RBAC (permissions in code, roles and assignments edited by board admins on screen), with an audit log and a demo reset.

**Architecture:** A permission catalog in `lib/permissions.ts`; `role_permission` and `audit_event` tables; one check, `can()` / `groupsWhere()` in `lib/rbac.ts`, using a recursive CTE over `person_group.parent_group_id`; admin mutations in `lib/roles-admin.ts` (guardrails + audit); screens under `/club/roles` and `/club/changes`. Migrations run on Fly through a `release_command`.

**Tech Stack:** Next.js 16.5.1 App Router (read `node_modules/next/dist/docs/` before using Next APIs), postgres.js raw SQL + Drizzle schema, drizzle-kit migrations, tsx check scripts.

**Spec:** `docs/superpowers/specs/2026-12-13-roles-rbac-design.md`

## Global Constraints

- On screen: "Role", "Permission", "Category", "Change log". The word "hats" appears nowhere on screen or in docs.
- Today's access preserved exactly: every persona sees the same tabs before and after.
- Club-wide = no group, or a group of kind `committee` or `staff_department`.
- Club admin: system role, can't be retired, can't lose `roles.manage`; last active Club admin assignment can't be ended. It does not get `team.manage`.
- Every role/assignment mutation writes one `audit_event` row with before/after, and re-checks `roles.manage` on the server.
- postgres.js: write JSON as `${JSON.stringify(x)}::jsonb`, not `tx.json()`; write subqueries inline, not as nested fragments.
- Never read `data/private` contents into commits; never print the demo password or production credentials.
- Checks run against `rinq_dev` only (`assertDevDatabase`).

## Review Focus

- A cycle in `parent_group_id` must not hang `can()`: the recursive CTE uses `union` (dedupe) so it terminates.
- Two admins ending each other's Club admin at the same time must not leave zero admins: the last-admin check and the update run in one transaction that locks the organization's Club admin assignments (`for update`).
- A malformed or unknown id in `/club/roles/[id]` or in a server action shows "not found" / an error banner, never a 500.
- Assignment dates: future `starts_on` grants nothing; `ends_on = today` still grants (matches existing `ends_on >= current_date`).
- Creating a role whose name already exists (generated key collides with `unique(organization_id, key)`) shows a friendly error, not a 500.

---

### Task 1: Schema, migration with default data, Fly release migrations

**Files:**
- Modify: `db/schema/people.ts` (role_type: `isSystem`, `retiredAt`; role_assignment: `createdByPersonId`, `endedByPersonId`; new `rolePermission`), create `db/schema/audit.ts` (`auditEvent`), `db/schema/index.ts`
- Create: `db/migrations/0001_*.sql` via `pnpm db:generate`, then append the data step
- Create: `lib/roles-defaults.ts` (the default table, shared), `db/migrate-prod.mjs`
- Modify: `Dockerfile`, `fly.toml`
- Test: `db/rbac-check.ts`, `package.json` script `"db:rbac:check": "tsx db/rbac-check.ts"`

**Interfaces:**
- Produces: tables `role_permission(organization_id, role_type_id, permission, created_at)` unique `(role_type_id, permission)`; `audit_event(organization_id, actor_person_id, action, entity, entity_id, before, after, at)`; `DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionKey[]>` and `CLUB_ADMIN_KEY = "club_admin"` in `lib/roles-defaults.ts`.

- [ ] **Step 1: Write failing check** `db/rbac-check.ts` (same `ok()` / PASS-FAIL shape as `db/demo-check.ts`), section "schema": tables `role_permission`, `audit_event` exist; `role_type.is_system`, `role_type.retired_at`, `role_assignment.created_by_person_id`, `role_assignment.ended_by_person_id` exist (query `information_schema.columns`); a `club_admin` role exists per organization with `is_system`; role `commissioner` has exactly `club.view, people.search, accounts.view`; `team_manager` has `team.manage`; `player` has none; at least one active club-wide Club admin assignment exists.
- [ ] **Step 2: Run** `pnpm -s db:rbac:check` — Expected: FAIL on missing tables.
- [ ] **Step 3: Implement** schema columns/tables; `pnpm db:generate`; append to the generated SQL a data step: for each organization insert role `club_admin` ("Club admin", tier governance, is_system) if missing; insert default `role_permission` rows (same mapping as `lib/roles-defaults.ts`, as a `VALUES` list joined on `role_type.key`) only for roles with none; if the org has no active Club admin assignment, insert one (club-wide, `starts_on = current_date`) for each person with an active governance/staff assignment that is club-wide (no group, or group kind committee/staff_department). `pnpm db:migrate`.
- [ ] **Step 4: Run** `pnpm -s db:rbac:check` — Expected: all passed.
- [ ] **Step 5: Release migrations.** `db/migrate-prod.mjs`: `drizzle-orm/postgres-js/migrator` `migrate(db, { migrationsFolder: "./db/migrations" })` with `DATABASE_URL`. Dockerfile runtime stage copies `db/migrations`, `db/migrate-prod.mjs`, and `node_modules/drizzle-orm` + `node_modules/postgres` from the build stage if standalone tracing doesn't include them (check `.next/standalone/node_modules`). `fly.toml`: `[deploy] release_command = "node db/migrate-prod.mjs"`. Verify locally: `docker build` is optional; at minimum `node db/migrate-prod.mjs` against `rinq_dev` prints no error and applies nothing new (journal already has 0000 and 0001).
- [ ] **Step 6: Commit** schema, migration, defaults, check, Dockerfile, fly.toml.

### Task 2: The permission catalog and the check

**Files:**
- Create: `lib/permissions.ts`, `lib/rbac.ts`
- Modify: `lib/roles-defaults.ts` (add `ensureDefaultRoles(orgId)`), `db/seed.ts`, `db/import-teamsnap.ts` (call it after roles are inserted)
- Test: `db/rbac-check.ts` section "can"

**Interfaces:**
- Produces: `type PermissionKey = "club.view" | "people.search" | "accounts.view" | "team.manage" | "roles.manage" | "audit.view"`; `PERMISSIONS: { key, label, description, scopable: boolean }[]`; `can(personId: string, permission: PermissionKey, groupId?: string): Promise<boolean>`; `groupsWhere(personId: string, permission: PermissionKey): Promise<"club" | string[]>`; `groupsHeldOn(personId, permission): Promise<string[]>` (explicit group assignments only, no club-wide, expanded to descendants; for the Calendar); `ensureDefaultRoles(orgId: string): Promise<void>`.

- [ ] **Step 1: Write failing checks** (create a throwaway division D with child team T, a role R with `team.manage`, a fresh person; clean up in `finally`): R on D → `can(p,"team.manage",T)` true, `groupsWhere` includes D and T; R on T → `can(…,D)` false; R club-wide (no group) → `groupsWhere` = `"club"`; a role with `club.view` held on T → `can(p,"club.view")` false; held on a committee group → true; ended yesterday → false; ends today → true; starts tomorrow → false; retired role → false; parent cycle (D.parent = T, T.parent = D) → `can` returns within 2s; `ensureDefaultRoles` twice → same `role_permission` count; after removing a permission from commissioner, `ensureDefaultRoles` doesn't restore it (restore it after).
- [ ] **Step 2: Run** `pnpm -s db:rbac:check` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `can` / `groupsWhere` / `groupsHeldOn` as single queries with a `with recursive` CTE using `union`; `ensureDefaultRoles` mirrors the migration data step.
- [ ] **Step 4: Run** `pnpm -s db:rbac:check && pnpm -s typecheck` — Expected: all passed, no type errors.
- [ ] **Step 5: Commit.**

### Task 3: Swap every access check to permissions

**Files:**
- Modify: `lib/nav.ts` (`tabsFor` uses `can(club.view)` and `groupsWhere(team.manage)`; drop `seesClub`; `tryThis` gains `admin: boolean` first: "Open Club › Roles", href `/club/roles`), `lib/queries.ts` (`managedTeams` from `groupsWhere(team.manage)` filtered to kind team/program/level, `"club"` = all such groups; `hats` renamed `myRoles`), `lib/schedule.ts` (the `'manage'` branch from `groupsHeldOn`), `app/home/page.tsx` ("Your roles", staff blocks on `club.view`, badge colors by category), `app/club/page.tsx` (`club.view` gate; search on `people.search`; owing card on `accounts.view`), `app/login/page.tsx`, `app/teams/page.tsx`
- Test: `db/rbac-check.ts` section "tabs"

**Interfaces:**
- Consumes: `can`, `groupsWhere`, `groupsHeldOn` (Task 2).
- Produces: `tabsFor(personId)` unchanged signature; `tryThis({ admin, staff, hasKids, manages })`.

- [ ] **Step 1: Snapshot before.** Before touching code, write `db/rbac-tabs.json` (scratch, not committed; path in `$TMPDIR` or the scratchpad) with `{ personId: tabs[] }` for every persona via today's `tabsFor`, plus `managedTeams(id).map(t=>t.teamId)` sorted.
- [ ] **Step 2: Write failing check:** for every persona, `tabsFor` and managed team ids equal the snapshot (path passed by env `RINQ_TABS_SNAPSHOT`); `seesClub` no longer exported from `lib/nav` (`grep` in the check or typecheck); `rg -n "tier ===|seesClub|'team_manager', 'team_owner'" app lib` returns nothing.
- [ ] **Step 3: Run** — Expected: FAIL on the grep assertion.
- [ ] **Step 4: Implement** the swaps.
- [ ] **Step 5: Run** `RINQ_TABS_SNAPSHOT=… pnpm -s db:rbac:check && pnpm -s typecheck && pnpm -s db:demo:check --register --fixes` — Expected: all passed.
- [ ] **Step 6: Commit.**

### Task 4: Admin mutations with guardrails and audit

**Files:**
- Create: `lib/roles-admin.ts`
- Test: `db/rbac-check.ts` section "admin"

**Interfaces:**
- Produces (each takes `actorId` first, checks `can(actorId,"roles.manage")` inside, returns `"ok" | "denied" | "notfound" | "invalid" | "duplicate" | "system" | "lastadmin"` or `{ id }` on create): `createRole(actorId, { name, description, category, permissions }): Promise<{ id: string } | Err>`; `updateRole(actorId, roleId, { name, description, category })`; `setRolePermissions(actorId, roleId, permissions: string[])` (unknown keys dropped; Club admin must keep `roles.manage` → `"system"`); `retireRole(actorId, roleId)` (Club admin → `"system"`); `copyRole(actorId, roleId)` → new role "Copy of X" with same permissions; `assignRole(actorId, { roleId, personId, groupId | null, startsOn })` (retired role → `"invalid"`; sets `created_by_person_id`); `endAssignment(actorId, assignmentId)` (sets `ends_on = current_date - 1`, because `ends_on = today` still grants, so access stops now; sets `ended_by_person_id`; last Club admin → `"lastadmin"`, done in one transaction locking Club admin assignments); `roleList(orgId)`, `roleDetail(orgId, roleId)`, `changeLog(orgId, limit)` (reads). Ids validated with a strict uuid regex → `"notfound"`. New role key = slug of name; collision → `"duplicate"`. Each successful mutation inserts one `audit_event` (`role.create`, `role.update`, `role.permissions`, `role.retire`, `role.copy`, `assignment.create`, `assignment.end`) with before/after.
- [ ] **Step 1: Write failing checks:** non-admin `createRole` → `"denied"` and no row; admin create → id, one audit row; same name again → `"duplicate"`; `setRolePermissions` on Club admin without `roles.manage` → `"system"`; `retireRole(clubAdmin)` → `"system"`; assign then `can` true, end then `can` false and audit rows for both; ending every Club admin assignment in turn → the last returns `"lastadmin"`; `"not-a-uuid"` → `"notfound"`; retired role assign → `"invalid"`. Clean up created rows in `finally`.
- [ ] **Step 2: Run** — Expected: FAIL (module not found).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm -s db:rbac:check && pnpm -s typecheck` — Expected: all passed.
- [ ] **Step 5: Commit.**

### Task 5: Screens

**Files:**
- Create: `app/club/roles/page.tsx`, `app/club/roles/new/page.tsx`, `app/club/roles/[id]/page.tsx`, `app/club/roles/actions.ts`, `app/club/changes/page.tsx`
- Modify: `app/club/page.tsx` (Roles and Change log links when permitted), `app/app.css` (only what the design system lacks)
- Test: extend the curl smoke script (`/private/tmp/claude-501/s/319223529409/scratchpad/smoke.sh`) and a Playwright pass

**Interfaces:**
- Consumes: `lib/roles-admin.ts`, `PERMISSIONS`, `searchPeople`.
- Server actions redirect with `?saved=` / `?error=<code>` and the page maps codes to sentences.

- [ ] **Step 1: Smoke cases first** (they fail: 404): admin persona `/club/roles` 200 and lists "Club admin"; parent persona `/club/roles` → 307 to `/home`; `/club/roles/not-a-uuid` → 200 with "not found" text; `/club/changes` 200 for admin.
- [ ] **Step 2: Run smoke** — Expected: those cases FAIL.
- [ ] **Step 3: Build** the list (grouped by category, people count, permission labels, retired greyed at bottom), role page (form: name, description, category with datalist; permission checkboxes with descriptions and "can be limited to a team or division" on scopable; Copy; Retire with count confirmation; holders table with End; Assign form: person search via `?q=` then pick, scope select "Whole club" + groups sorted by kind/name, start date), new page, change log (who, plain sentence, when).
- [ ] **Step 4: Run smoke + Playwright walk** as the admin persona: create role "Snack bar lead" with `club.view`, assign it to a non-staff persona, log in as them and see the Club tab, end it, see it gone, find all four events in the change log. Expected: each step as described; screenshots look right.
- [ ] **Step 5: Commit.**

### Task 6: Demo reset of role state, and docs

**Files:**
- Modify: `lib/demo-data.ts` (`loadDemo` restores role state then `ensureDefaultRoles`), `README.md`, `db/README.md`, `db/diagram.ts` (+ regenerate `db/SCHEMA.md` with `pnpm db:diagram`), spec status line
- Test: `db/rbac-check.ts` section "reset"

**Interfaces:**
- Consumes: `ensureDefaultRoles`, `DEFAULT_ROLE_PERMISSIONS`, roles-admin functions.

- [ ] **Step 1: Write failing check:** snapshot `(role count, role_permission rows, active assignment count, audit_event count=0 after load)`; then via roles-admin: create a role, assign it, remove `accounts.view` from commissioner, rename Club staff, retire team_owner, end one imported assignment; `loadDemo()`; snapshot equals the first.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** the restore list from the spec's Demo section (delete screen-created roles and assignments, clear screen-ended `ends_on`, un-retire and restore names/categories/permissions of default roles from `lib/roles-defaults.ts` — store default names and categories there too, delete `audit_event`), then `ensureDefaultRoles`. Update docs: README member-tabs paragraph (Club › Roles, Change log, permissions), db README table row (no "hats"), diagram blurb.
- [ ] **Step 4: Run** `pnpm -s db:rbac:check && pnpm -s db:demo:check --register --fixes && pnpm -s typecheck && pnpm -s db:check` and the smoke script — Expected: all passed.
- [ ] **Step 5: Commit.**
