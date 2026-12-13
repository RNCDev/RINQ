# Roles and permissions (scoped RBAC): design

Date: 2026-12-13. Status: approved in conversation; builder check done (answers folded in below).

## Why

Wissahickon has a layered way of organizing people (board, staff, volunteers, players), and that may change: new layers, renamed roles, roles gaining or losing powers, divisions merging or splitting. Board admins must be able to make those changes **on a screen, without a developer**.

Today nothing stores what a role may do. Code decides access from the role type's `tier` text (`governance` or `staff` sees the Club tab, in `lib/nav.ts`) and from hard-coded role keys (`team_manager`, `team_owner`, `program_head`, `coach` in `lib/queries.ts` `managedTeams` and `lib/schedule.ts`). Every feature after this one (messaging, waivers and medical forms, RSVP and attendance, coach compliance, public tickets, accounting export) needs to ask "may this person do X for this group?", so this comes first.

## Goals

- A typical RBAC structure: **permissions** (fixed, in code) → **roles** (data, edited by board admins) → **role assignments** (a person holds a role, for the whole club or for one group, with dates).
- One permission check used everywhere: `can(person, permission, group?)`.
- A role held on a group also applies to every group under it (a division role covers its teams).
- Board admins manage roles and assignments through a screen in the Club tab.
- Every change is recorded in an audit log that admins can read.
- Today's access is preserved exactly when moving over.
- New features add their own permissions to the catalog as they're built; gaps found later are expected and fine.

## Non-goals

- Admins inventing new permissions. A permission is a check in code; new ones come with features.
- Per-person exceptions (grant or deny one permission to one person). Rejected: it makes "why can Pat see this?" unanswerable from Pat's roles. Copying a role covers most of the need.
- Rule-based access (ABAC).
- The "Acting as…" switcher from doc 02. Scoping already keeps a team role from acting club-wide. Revisit if the board asks.
- Guardian powers. They stay on `guardianship` (its own flags), not roles. Being a parent is not a role.
- Real sign-in. Personas and "log in as" stay as they are.

## Anti-goals

- A board admin locking everyone (including themselves) out of role management.
- Any existing persona losing or gaining access as a side effect of the move.
- The word "hats" anywhere on screen.

## Approaches considered

- **A. Scoped RBAC: permissions in code, roles edited on screen. Chosen.** Standard, explainable from one screen. Cost: a new kind of permission needs a developer.
- B. A plus per-person grant/deny overrides. Rejected (see non-goals).
- C. Rule-based (ABAC). Rejected: board members would be writing logic, and errors could expose minors' data.

## Names

- On screen: **Role**, **Permission**, **Role assignment** ("people holding this role"), **Category** (for sorting), **Change log**.
- In the database the existing tables keep their names: `role_type` is the Role table, `role_assignment` stays. `tier` is shown as Category and grants nothing. (Builder's call; see below.)
- "Your hats" on Home becomes "Your roles". Docs and `db/SCHEMA.md` / `db/diagram.ts` lose "hats".

## The model

### Permission catalog (code: `lib/permissions.ts`)

Each permission has a key, a plain-English label, a short description, and whether it can be **scoped** to a group or only counts when held **club-wide**.

"Club-wide" means held with no group, **or held on a club body**: a group of kind `committee` or `staff_department` (the Board, Front desk). The seed database holds its board and front-desk roles that way; the imported data holds them with no group. Both must keep the Club tab.

| Key | Label | Scope | Used by today |
|---|---|---|---|
| `club.view` | See the Club tab | club-wide only | Club tab, Home staff stats, "Today on the rink", the no-guardian card |
| `people.search` | Search people | club-wide only | People search on Club |
| `accounts.view` | See house accounts | club-wide only | "House accounts owing" on Club |
| `team.manage` | Run a team | scopable | Teams tab: roster with guardian status, next ice, team message; the "manage" reason in the schedule |
| `roles.manage` | Manage roles | club-wide only | The roles screens |
| `audit.view` | See the change log | club-wide only | The change log screen |

Messaging adds its permissions (posting to a group, reading the club inbox) when it's built. Later features do the same.

### Tables (new and changed)

- `role_type` (the Role): add `is_system boolean not null default false` (the Club admin role), `retired_at timestamptz` (retired roles grant nothing and can't be assigned; existing assignments stay visible as retired). Keep `key`, `name`, `tier` (Category), `description`.
- `role_permission` (new): `organization_id`, `role_type_id` → role_type, `permission` text (a catalog key), `created_at`; unique `(role_type_id, permission)`. Unknown keys are ignored by `can()`.
- `role_assignment`: add `created_by_person_id` and `ended_by_person_id` (→ person, nullable). Null means it came from import or seed. Ending an assignment sets `ends_on` to yesterday (an `ends_on` of today still grants, matching existing queries) and `ended_by_person_id`; assignments are never deleted from the screen.
- `audit_event` (new, general purpose, later features reuse it): `organization_id`, `actor_person_id`, `action` text (e.g. `role.create`, `role.update`, `role.permissions`, `role.retire`, `assignment.create`, `assignment.end`), `entity` text, `entity_id` uuid, `before` jsonb, `after` jsonb, `at` timestamptz default now(); index `(organization_id, at desc)`.

### The check (`lib/rbac.ts`)

- `can(personId, permission, groupId?)`: true when the person has an **active** assignment (started, not ended, role not retired) whose role grants the permission, and either the assignment is club-wide, or (for scopable permissions) its group is `groupId` or an ancestor of it via `parent_group_id`. Club-wide-only permissions count only from club-wide assignments (no group, or a committee / staff department group).
- `groupsWhere(personId, permission)`: `"club"` if held with no group, otherwise the set of group ids where it applies, **expanded to all descendants**. The Teams tab lists teams from this (filtered to team-like groups; `"club"` lists every team). The Calendar's "manage" reason uses only assignments held on a group, never a club-wide one, so it doesn't mark every session. No default role holds `team.manage` club-wide.
- One SQL query per call with a recursive CTE over `person_group.parent_group_id`. No caching layer.
- Replaces: `seesClub` (→ `can(me, "club.view")`), the key lists in `managedTeams` and `lib/schedule.ts` (→ `team.manage`), and the tier-name checks in `lib/nav.ts`, `app/home/page.tsx`, `app/club/page.tsx`, `app/login/page.tsx`. Each Club section checks its own permission (`people.search`, `accounts.view`).
- Everyday members need no role to see their own Home, Calendar, Register and Account.

### Default roles

`lib/roles-defaults.ts` holds the default permission sets for the seven imported keys plus Club admin, and `ensureDefaultRoles(orgId)` applies them idempotently (creates the Club admin role if missing; adds default `role_permission` rows only for roles that have none yet, so it never undoes an admin's edits).

| Role | Category | Permissions |
|---|---|---|
| Club admin (system, can't be deleted or retired) | governance | club.view, people.search, accounts.view, roles.manage, audit.view (not team.manage, so the admin persona doesn't suddenly get a Teams tab; an admin can add it) |
| Commissioner, League owner | governance | club.view, people.search, accounts.view |
| Club staff | staff | club.view, people.search, accounts.view |
| Team owner, Team manager | volunteer | team.manage |
| Player, Non-player | participant | none |
| Board member, Front desk (seed) | governance / staff | club.view, people.search, accounts.view |
| Program head (seed), Coach (if present) | volunteer | team.manage |
| Member, Skater, Session host (seed) | — | none |

This reproduces today's access: tier governance/staff → Club tab; team_manager/team_owner/program_head → Teams tab. Any role key not in this table gets no permissions.

**Who holds Club admin.** If the organization has no active Club admin assignment, `ensureDefaultRoles` gives Club admin (club-wide) to every person holding an active governance- or staff-category assignment that is club-wide by the rule above. On the imported/live data that is the club staff, commissioners and league owner; on the seed it is Alex. It never runs while someone already holds Club admin, so an admin's changes stick. The migration's data step applies the same rule in SQL, so the live site has admins right after deploy, before anyone presses Reset.

Called from `db/seed.ts`, `db/import-teamsnap.ts`, and `loadDemo()`. A SQL data step in the new migration does the same for databases that already exist (the live one), so access works right after deploy without pressing Reset.

### Guardrails

- Club admin can't be retired, renamed away from system status, or lose `roles.manage`.
- The last active Club admin assignment in the organization can't be ended.
- Only people with `roles.manage` can use the role screens and their server actions; every action re-checks on the server.
- Retiring a role that people hold asks for confirmation and shows how many lose access.

## Screens (under the Club tab)

Visible only with `roles.manage` (change log with `audit.view`). Built with the existing `rq-*` design system.

```
Club › Roles                                   [+ New role]   Change log →
┌ Governance ──────────────────────────────────────────────┐
│ Club admin 🔒     1 person   All permissions              │
│ Commissioner      4 people   Club tab · People · Accounts │
├ Volunteer ───────────────────────────────────────────────┤
│ Team manager     56 people   Run a team                   │
└──────────────────────────────────────────────────────────┘
```

- `/club/roles`: roles grouped by category, people count, permission summary; retired roles at the bottom, greyed.
- `/club/roles/new` and `/club/roles/[id]`: name, description, category (pick existing or type new), permission checklist with labels and descriptions (scopable ones marked "can be limited to a team or division"), "Copy this role", "Retire". Below: people holding it (name, scope, since, ended), **Assign** (person search, then Club-wide or a group picker, start date defaulting today), **End** per row. Recent changes for this role.
- `/club/changes`: the audit log, newest first: who, what, when, before → after in plain words.
- The Club page gets a "Roles" link for people with `roles.manage`.

## Demo

- `loadDemo()` (and so "Reset the demo") restores role state, then calls `ensureDefaultRoles` (which re-grants Club admin by the rule above). Restoring role state means: deletes roles created on screen and their assignments, deletes assignments created on screen (`created_by_person_id` not null), including Club admin ones, clears `ends_on` / `ended_by_person_id` on assignments ended on screen, un-retires and restores default permissions on the default roles, restores names/descriptions/categories of default roles, and deletes `audit_event` rows. Edits by board members are expected to be undone by Reset.
- Log-in-as "Try" hint: people with `roles.manage` get "Open Club › Roles" first.

## Deploy

The live database needs the new migration. The production image has no dev tools and reading the production database URL from here was refused, so migrations run on Fly at deploy: add a `release_command` that runs a small Node script applying `db/migrations` with `drizzle-orm`'s postgres-js migrator (both already runtime dependencies), and copy the migrations folder and the script into the image. The live database was restored from a `db:migrate`-ed local database, so its migration journal should already list `0000_init`; the builder verifies the script skips it (or handles a missing journal) before the first deploy.

## Testing

Follow the project's pattern (`db/demo-check.ts`-style tsx checks against `rinq_dev`, plus the curl smoke script and a browser pass). At minimum:

- `can()` club-wide vs scoped vs inherited from a parent division; club-wide-only permission ignored on a scoped assignment; ended assignment, future assignment and retired role grant nothing.
- `ensureDefaultRoles` is idempotent and doesn't undo an edit.
- After migration and defaults, every persona sees exactly the tabs they saw before (snapshot today's tabs per persona first).
- Guardrails: can't end the last Club admin; can't retire Club admin; non-admin server action is refused.
- Every role/assignment action writes one audit row with before/after.
- Reset restores role state after on-screen edits.

## Left to the builder

- Exact SQL of `can()` / `groupsWhere()` and the recursive CTE.
- Whether to rename `role_type` to `role` in the database (default: don't).
- Layout details of the screens within the design system.
- The audit log's wording per action.
- How the migration data step and `ensureDefaultRoles` share the default table (or a check that they match).
