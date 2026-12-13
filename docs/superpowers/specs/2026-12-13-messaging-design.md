# Messaging: design

Date: 2026-12-13. Status: approved in conversation; builder check done (calls marked “Call:” below).

## Why

Members must be able to message club management and every team and division they're part of. TeamSnap's users complain most about messages scattered across chat, email and alerts, and ask for "a single team chat" (docs/research/teamsnap.md). The board will compare RINQ's messaging with TeamSnap's directly, so it has to feel like a real, simple group chat, with the club office one tap away.

## Goals

- A **Messages** tab for everyone, with an unread count.
- **Club office**: each member has one private conversation with the office. People with "Read the club inbox" see all of them in one shared inbox and answer as the club office.
- **Group chat**: one conversation per team, program, level and division. Everyone in it can post. People with "Moderate group chat" for that group can pin, unpin and remove messages.
- **Announcements**: people with "Post announcements" post pinned announcements, to one group (scoped) or to the whole club (club-wide).
- New posts appear without reloading the page (the open conversation refreshes every few seconds).
- Built on roles and permissions: every rule is a `can()` check.

## Non-goals

- Sending email or text. The demo sends nothing; each message notes how many people it would also reach by email or text.
- Private messages between members (SafeSport limits private adult–minor messaging; also scope).
- Editing messages, attachments, reactions, threads, typing indicators, push notifications, notification preferences.
- Real-time infrastructure (websockets). Polling is enough for the demo.
- Logins for minors. Minors are represented by their guardians.

## Anti-goals

- Made-up words attributed to real people. The personas are real club members too, so seeded demo messages are posted only as "Club office" with no personal name shown, and every conversation says demo messages are made up. (Call: builder check pointed out personas are real people.)
- A removed message disappearing from the record. Removal only hides its text; the row stays and the change log records who removed it.
- Anyone seeing a conversation they're not part of.

## Approaches considered

- **One conversation model for everything (chosen).** A conversation is either a group's chat, a member's office thread, or the club-wide announcements feed; messages belong to a conversation. Chat, inbox and announcements share posting, unread counts and moderation.
- Separate systems for chat, inbox and announcements: the same features built three times.
- A hosted chat service: a new vendor, separate accounts, club data outside the database. Not worth it for a demo.

Decided in conversation: group chat where everyone can post, with coaches and managers moderating (pin and remove).

## The model

### Permissions (added to `lib/permissions.ts`)

| Key | Label | Scope |
|---|---|---|
| `messages.inbox` | Read the club inbox | club-wide only |
| `messages.announce` | Post announcements | scopable (club-wide = whole club) |
| `messages.moderate` | Moderate group chat | scopable |

Defaults (`lib/roles-defaults.ts` and a data step in the new migration, which adds them to the default roles only where an admin hasn't edited the role):

- Club admin, Commissioner, League owner, Club staff, Board member, Front desk: `messages.inbox`, `messages.announce`, `messages.moderate` (held club-wide, so someone above the team can always remove a message; call).
- Team owner, Team manager, Program head, Coach: `messages.moderate`, `messages.announce` (held on their team, so scoped to it).

### Club bodies count as club-wide (change to `lib/rbac.ts`)

A role held on a club body (a group of kind `committee` or `staff_department`, such as the Board or Front desk) now counts as held club-wide for **every** permission, not only club-wide-only ones. Before, a scopable permission held on the Board applied only to the Board group itself, which means nothing. No existing data holds a scopable permission on a club body, so today's access doesn't change. (Call: without this, the seed's board and front-desk roles couldn't announce to the club.)

### Tables

- `conversation`: `organization_id`, `kind` (enum `group`, `office`, `club`), `group_id` (for `group`; unique), `person_id` (for `office`: the member; unique), `created_at`. One `club` conversation per organization (unique per org for that kind). Conversations are created when first needed.
- `message`: `organization_id`, `conversation_id`, `author_person_id` (nullable only for seeded "Club office" messages), `as_office` boolean (an inbox reply shown as "Club office · Name"), `body` text (1–2000 chars), `is_announcement` boolean, `pinned_at`, `pinned_by_person_id`, `removed_at`, `removed_by_person_id`, `created_at`; index `(conversation_id, created_at)`.
- `conversation_read`: `conversation_id`, `person_id`, `last_read_at`; primary key on the pair.

### Who is in a conversation (`lib/messages.ts`)

- **Group conversation for group G:**
  - the roster of G and of every group under G (a division includes its teams' rosters),
  - guardians of minors on that roster, where the guardianship has `receives_messages` and hasn't ended,
  - people who hold `team.manage`, `messages.moderate` or `messages.announce` on G (via `groupsWhere`, so a division role covers its teams).
- Club-wide holders (no group, or a club body) of `team.manage`, `messages.moderate` or `messages.announce` **may open, post in and moderate any group conversation**, but a group's conversation is **listed and counted** for them only if they reach it by the three rules above (roster, guardian, or a role held on that group or a group above it). Otherwise every admin would carry ~30 chats and their badge. They reach any group chat from "All group chats" on the inbox page. "Would also reach N" counts only the listed members. (Call.)
- **A person's group conversations** are every team, program, level or division group they reach by those rules (including the division above a team they're on). Divisions are the `program` and `level` groups that have teams under them.
- **Office conversation of member M:** M, plus everyone with `messages.inbox`.
- **Club conversation:** everyone in the organization reads it; only `messages.announce` held club-wide may post.

Every page and action checks membership on the server.

### Rules

- Post in a group conversation: a member of it. Post an announcement there: `can(me, "messages.announce", G)`.
- Post in the club conversation: `messages.announce` club-wide; every post there is an announcement.
- Post in an office thread: the member themself, or an inbox holder (their post is `as_office`).
- Pin, unpin, remove in a group conversation: `can(me, "messages.moderate", G)`. In the club conversation: `messages.announce` club-wide. Office threads: no pinning; inbox holders may remove.
- Announcements are pinned when posted. Pinned messages show at the top of the conversation, newest first.
- Removal writes an `audit_event` (`message.remove`) and pinning writes `message.pin` / `message.unpin`. Removed messages show "Removed by a moderator" in place of the text.
- "Would also email or text": the number of other members of the conversation who have an email or phone contact point, counting guardians in place of minors. Shown under each message as "Would also reach N people by email or text (demo: not sent)".
- Unread: messages newer than the person's `last_read_at` that they didn't write. Opening a conversation marks it read. This applies to a person's own conversations, including their own Club office thread.
- **The inbox is shared.** Another member's office thread is **Waiting** when its newest message is from the member (not `as_office`); any one inbox holder's reply clears it for all of them. Per-person read markers aren't used for other members' threads. An inbox holder's Messages badge is their own unread count plus the number of Waiting threads. (Call.)

## Screens

```
Messages                                         
┌ Conversations ───────┐ ┌ U12 Blue ─────────────────────────────┐
│ Club office        2 │ │ 📌 Announcement · Brian (manager)       │
│ Club announcements   │ │    Practice moved to 6:30 Saturday      │
│ U12 Blue           1 │ ├─────────────────────────────────────────┤
│ Youth Hockey         │ │ Brian: Who can drive to Hatfield?       │
│ Men's Hockey         │ │ You: I can take two.                    │
└──────────────────────┘ │ [ Write a message…            ] [Send]  │
                         │ ☐ Post as announcement (if allowed)     │
                         └─────────────────────────────────────────┘
```

- `/messages`: conversation list (office first, then club announcements, then groups by name) with unread counts; opens the most recent unread or the office thread.
- `/messages/[id]`: the list plus the conversation: pinned strip, messages oldest to newest, composer at the bottom, "Post as announcement" when allowed, moderator buttons (Pin, Unpin, Remove) on each message when allowed. A small client component calls `router.refresh()` every 5 seconds while the tab is visible.
- `/messages/inbox` (with `messages.inbox`): every member's office thread with the latest message, Waiting ones first, then newest first. Opening one goes to `/messages/[id]`. Below it, "All group chats" lists every group conversation for club-wide moderators and announcers. Inbox holders see "Club inbox · N waiting" at the top of their conversation list.
- App bar: a Messages tab for everyone, showing the unread count.
- Teams page: the disabled "Message the team" card becomes a link to the team's conversation.
- Home: an insight when the office has replied and it's unread.
- Log-in "Try" hints and Home "Try this": add messaging for personas whose current hint is the generic Calendar one, if any.

## Demo

- `loadDemo()` deletes all conversations, messages and read markers and seeds:
  - for each persona, an office thread holding one "Club office" welcome message, unread for the persona;
  - for each persona's first team (managed or on the roster), one pinned "Club office" announcement;
  - one "Club office" club announcement.
  - Nothing is written in a real person's name; everything else in the demo is what board members type themselves. `as_office` messages always show "Club office"; for messages typed in the demo by an inbox holder, the screen shows "Club office · First name". Seeded ones have no name (stored with a null author).
- Every conversation shows "Demo messages are made up."
- Reset restores this state.

## Testing

`db/messages-check.ts` (same pattern as `db/rbac-check.ts`), run against `rinq_dev`:

- Membership: roster member, guardian with `receives_messages`, guardian without it, ended guardianship, division member through a team, manager via role, outsider.
- Posting: member can post; outsider can't; announcement needs `messages.announce` for that group; club conversation only for club-wide announcers.
- Office: member sees only their own thread; inbox holder sees all and posts as office; another member can't open it.
- Moderation: moderator pins, unpins, removes (audit rows written); plain member can't; removed text is hidden.
- Unread counts and mark-read.
- Bad ids and empty or too-long bodies return codes, never throw.
- `loadDemo()` resets messages.
- Every persona's tabs are as before, plus Messages.

Plus the smoke script and a browser walk: a parent posts in their team chat, the manager persona sees it and pins it, staff answer an office thread from the inbox, the parent sees the unread reply.

## Left to the builder

- Exact SQL for membership and unread counts.
- Composer and list layout within the design system.
- Wording of seeded demo messages (plain, club-like, no real-person attributions).
