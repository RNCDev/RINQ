# Messaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Messages tab with a private Club office thread per member (shared staff inbox), one group chat per team/program/level/division with moderation, and announcements, all governed by `can()`.

**Architecture:** Tables `conversation`, `message`, `conversation_read`; three new permissions; all rules in `lib/messages.ts` (membership, listing, posting, moderation, unread, inbox); pages under `/messages` with a small client poller calling `router.refresh()`; demo seed/reset in `lib/demo-data.ts`.

**Tech Stack:** Next.js 16.5.1 App Router (read `node_modules/next/dist/docs/` first; `router.refresh()` from `next/navigation` for polling), postgres.js raw SQL, Drizzle schema, drizzle-kit migrations (run on Fly by `release_command`), tsx checks.

**Spec:** `docs/superpowers/specs/2026-12-13-messaging-design.md`

## Global Constraints

- Every read and write checks membership/permission on the server; outsiders get "notfound", never the content.
- Nothing is sent. Each message shows "Would also reach N people by email or text (demo: not sent)".
- Seeded messages are `as_office` with a null author and show only "Club office". No made-up words under a real person's name.
- Removal hides text ("Removed by a moderator"), keeps the row, and writes `audit_event` `message.remove`; pin/unpin write `message.pin` / `message.unpin`.
- Body 1–2000 characters after trimming.
- A role held on a club body (committee, staff_department) counts as club-wide for every permission.
- postgres.js: JSON as `${JSON.stringify(x)}::jsonb`; transaction type `postgres.TransactionSql<Record<string, never>>`.
- Checks run against `rinq_dev` only and clean up after themselves.
- Every persona keeps their tabs, plus Messages.

## Review Focus

- A guardian whose guardianship ended, or whose `receives_messages` is false, must not see the kid's team chat.
- A club-wide moderator opening a group chat they're not listed in can read, post and moderate, but it must not appear in their list or badge.
- Posting into an office thread that isn't yours (as a non-inbox holder) by forging the conversation id must be refused.
- Malformed conversation/message ids and `?c=__proto__`-style query values must not 500.
- A member removed from a roster loses the team chat immediately (membership is computed, never stored).

---

### Task 1: Schema, permissions, defaults, club-body rule

**Files:** `db/schema/messages.ts` (new), `db/schema/enums.ts` (`conversationKind`), `db/schema/index.ts`, `db/migrations/0002_*.sql` (generated + data step), `lib/permissions.ts`, `lib/roles-defaults.ts`, `lib/rbac.ts`, `db/rbac-check.ts`

**Interfaces — Produces:** tables `conversation(id, organization_id, kind, group_id unique, person_id unique, created_at)` with a partial unique index on `(organization_id) where kind = 'club'`; `message(id, organization_id, conversation_id, author_person_id null, as_office, body, is_announcement, pinned_at, pinned_by_person_id, removed_at, removed_by_person_id, created_at)` index `(conversation_id, created_at)`; `conversation_read(conversation_id, person_id, last_read_at)` PK pair. `PermissionKey` gains `"messages.inbox" | "messages.announce" | "messages.moderate"`.

- [ ] **Step 1: Failing checks** in `db/rbac-check.ts`: schema section asserts the three tables exist and `club_admin` / `commissioner` / `team_manager` permissions include the new defaults (spec table); the migration-agreement check reads **all** `db/migrations/*.sql` data steps (union of pairs) against `DEFAULT_ROLE_PERMISSIONS`; can section: a scopable permission (`messages.announce`) held on a committee → `groupsWhere` is `"club"` and `can(p, "messages.announce", anyTeam)` is true.
- [ ] **Step 2: Run** `pnpm -s db:rbac:check` — Expected: FAIL.
- [ ] **Step 3: Implement** schema, `pnpm db:generate`, append the data step: insert new default permissions for default role keys only where the role has no `audit_event` (`not exists (select 1 from audit_event e where e.entity_id = r.id)`) and doesn't already have it; update defaults and catalog; in `holdings()` map club-body scope to null for every permission. `pnpm db:migrate`.
- [ ] **Step 4: Run** `RINQ_TABS_SNAPSHOT=… pnpm -s db:rbac:check && pnpm -s typecheck` — Expected: all passed (persona tabs unchanged at this point).
- [ ] **Step 5: Commit.**

### Task 2: `lib/messages.ts`

**Files:** `lib/messages.ts`, `db/messages-check.ts`, `package.json` (`db:messages:check`)

**Interfaces — Produces:**
- `type Conv = { id: string; kind: "group" | "office" | "club"; title: string; groupId: string | null; ownerId: string | null; unread: number; waiting?: boolean; last: string | null }`
- `myConversations(personId): Promise<Conv[]>` — office (own) first, club, then listed groups by name; creates missing conversation rows (`on conflict do nothing`).
- `openConversation(personId, conversationId): Promise<null | { conv: Conv; messages: Msg[]; can: { post: boolean; announce: boolean; moderate: boolean; asOffice: boolean }; reach: number }>` and marks it read for the person. `Msg = { id, author: string, mine: boolean, asOffice: boolean, body: string | null, announcement: boolean, pinned: boolean, removed: boolean, at: string }`.
- `postMessage(personId, conversationId, body, { announcement }): Promise<"ok" | "notfound" | "denied" | "invalid">`
- `setPinned(personId, messageId, pinned: boolean)`, `removeMessage(personId, messageId)`: same codes.
- `inbox(personId): Promise<null | { threads: { id, member, last, at, waiting }[]; groups: { id, title }[] }>` (null without `messages.inbox`; `groups` filled for club-wide moderators/announcers).
- `unreadTotal(personId): Promise<number>` (own unread + waiting threads for inbox holders).
- `conversationForGroup(personId, groupId): Promise<string | null>` (for the Teams link).

- [ ] **Step 1: Failing checks** in `db/messages-check.ts` (throwaway division D → team T, people, guardianships; cleanup in `finally`): roster member lists T and D; guardian with `receives_messages` lists T; guardian with it false, or ended, doesn't, and `openConversation` → null; outsider → null and post → "notfound"; a team manager role on T lists T; a club-wide moderator doesn't list T but can open, post and remove; member posts → ok; announcement without `messages.announce` → "denied"; club conversation post by a non-announcer → "denied"; plain member can't pin/remove → "denied"; moderator pin/unpin/remove → ok with audit rows; removed body is null with `removed` true; empty/2001-char body → "invalid"; malformed ids → "notfound"; office: member sees own thread only, another member opening it → null, inbox holder posts `asOffice`, thread waiting flips; unread counts and mark-read; `reach` excludes the poster.
- [ ] **Step 2: Run** `pnpm -s db:messages:check` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Membership as one CTE: groups reached via roster (`group_member` of G or any descendant), guardianship (`receives_messages`, `ended_at is null`), and group-held roles from `groupsHeldOn` for the three permissions (expanded to descendants and ancestors as the spec says: a role on a team lists that team's chat; a role on a division lists the division and its teams).
- [ ] **Step 4: Run** `pnpm -s db:messages:check && pnpm -s typecheck` — Expected: all passed.
- [ ] **Step 5: Commit.**

### Task 3: Screens

**Files:** `app/messages/page.tsx`, `app/messages/[id]/page.tsx`, `app/messages/inbox/page.tsx`, `app/messages/actions.ts`, `app/messages/Poll.tsx` (client), `app/messages/List.tsx`, `lib/nav.ts` (Messages tab for everyone, after Calendar), `app/AppBar.tsx` (unread badge), `app/teams/page.tsx` (link), `app/home/page.tsx` (office-reply insight), `app/app.css`; smoke script; tab snapshot check accepts the added tab.

- [ ] **Step 1: Smoke cases** (fail first): each persona sees a Messages tab; `/messages` 200 lists "Club office"; staff persona `/messages/inbox` 200; parent `/messages/inbox` → 307; `/messages/not-a-uuid` shows "isn't a conversation"; `/messages?c=__proto__` 200; Teams page links to the team chat.
- [ ] **Step 2: Run smoke** — Expected: FAIL.
- [ ] **Step 3: Build** pages per spec; actions redirect back to `/messages/{id}#end` with `?error=` codes; Poll refreshes every 5s while `document.visibilityState === "visible"`.
- [ ] **Step 4: Run smoke + browser walk**: parent posts in team chat → manager persona sees it, pins it → staff answers the parent's office thread from the inbox → parent sees unread badge and the reply. Screenshots.
- [ ] **Step 5: Commit.**

### Task 4: Demo seed and reset, docs

**Files:** `lib/demo-data.ts`, `db/messages-check.ts` (reset section), `README.md`, `db/README.md`, `db/diagram.ts` + `db/SCHEMA.md`

- [ ] **Step 1: Failing check:** after `loadDemo()` each persona has one unread office message, their first team has a pinned announcement, a club announcement exists, every seeded message is `as_office` with null author; after posting and `loadDemo()` again the counts are back.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** seeding inside the `loadDemo` transaction (delete reads, messages, conversations first). Update docs.
- [ ] **Step 4: Run** all checks (`db:rbac:check` with snapshot, `db:messages:check`, `db:demo:check --register --fixes`, typecheck, `db:check`, smoke) — Expected: all passed.
- [ ] **Step 5: Commit.**
