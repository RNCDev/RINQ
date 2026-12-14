# RSVP and attendance: design

## Why

The board is weighing whether RINQ should replace WSConnect, TeamSnap and wissskating.com. Availability and attendance are among the TeamSnap features families and coaches like most ("fast, simple scheduling plus RSVP and availability"). RINQ has to cover them for the board to take replacing TeamSnap seriously. This version is for **the coach**: knowing who's coming, and seeing who actually came. It isn't for the club's own records.

## Goals

- For every team or program session (practice or game), a family answers **Going · Maybe · Can't go**, with an optional short note. They can change it until the session starts.
- The coach sees the counts and each player's answer for upcoming sessions, and can nudge players who haven't answered.
- At or after a session, the coach takes attendance: **Present · Absent · Excused**.
- Over the season, the coach sees each player's record, for example "attended 11 of 14".

## Non-goals

- Attendance at shared skates, front-desk check-in, punch cards, and billing from attendance. These are the "club records" version, which isn't being built.
- Lineups, availability for whole date ranges, carpools and snacks.
- Reminder emails or texts. Nothing is sent in the demo.
- Changing how shared-skate sign-ups and hosting work.

## Anti-goals

- **A made-up answer or attendance mark that looks like a real family's choice.** Demo data is labelled as demo, and the personas' own families get none.
- **Families seeing each other's notes.** A note is seen by the family and the team's coaches only.
- **Breaking shared-skate sign-ups**, including the rule that cancels a skate when nobody hosts.

## Approaches considered

1. **Extend the existing session record (chosen).** `session_participant` already holds one record per person, session and role. It gains an answer field (`rsvp`, `rsvp_note`, `rsvp_at`, `rsvp_by`) and an attendance field (`attendance`, `attendance_at`, `attendance_by`). The answer survives once attendance is taken, and shared skates could use attendance later.
2. **Two new tables**, one for answers and one for attendance. That's cleaner to read, but it duplicates the per-person, per-session record the schedule already has.

## Decisions (made with the user)

- Attendance is the coach's tool (TeamSnap-style). The club-records version is left out.
- Approach 1: extend the sign-up record.

## Design

### Which sessions and which people

- **A team session** is a scheduled session from a `program` allocation that isn't cancelled. A session belongs to the groups in `session_eligible_group`.
- **Expected:** the active roster (`group_member`, not ended) of those groups. These are the people who are asked to answer and whose attendance is taken.
- **Not counted:**
  - coaches and managers on a session, unless they are also on the roster;
  - people who have no `session_participant` row; they count as "No reply".
- **Shared skates** keep their current sign-up and host buttons and get none of this.

### Who answers

- An adult answers for themselves.
- **A minor** (active guardianship, or under 18; the forms rule) is answered for by any guardian whose guardianship hasn't ended. A teen with a login may answer for themselves, and a guardian can change the answer.
- **Changes close at the session's start.** After that, answering returns "closed".
- **The note** is at most 140 characters. It is seen by whoever may answer for the player and by the team's coaches.

### Who takes attendance

- Anyone holding `team.manage` on one of the session's groups, or on a group above it (`groupsHeldOn`), takes attendance. Holding it club-wide does not count, matching the forms rule.
- **When:** from 30 minutes before the start until 7 days after the end. Outside that window the sheet is read-only.
- **The sheet starts from the answers:** Going and Maybe start as Present, Can't go starts as Excused, and No reply starts blank. The coach saves the whole sheet at once, and **can't save until every expected player has a mark**. Saving writes a mark for every expected player. *(Builder-check call: no blanks after a save, so the counts are never ambiguous.)*
- **A session's attendance is "taken"** when any of its rows has an `attendance` value. Saving fills all of them.
- **The answer is never overwritten:** marking someone Present who said "Can't go" leaves the answer as it was.

### What the coach sees (Teams tab)

- **Next sessions:** for each of the next few team sessions, counts like "14 going · 2 maybe · 1 can't · 3 no reply", and a list of players with their answer and note.
- **"Nudge the no-replies"** posts one message in the team chat, as the coach: "3 of you haven't said whether you're coming to Saturday's practice: …", with first names. It uses `postMessage`, so the usual chat rules apply.
- **Take attendance:** a link on sessions in the attendance window.
- **Roster column:** "Attended 11 of 14" for the season. The 11 is sessions marked Present, and the 14 is sessions marked Present or Absent. Excused is left out of both and shown separately ("· 2 excused"). *(Builder-check call.)*

### What families see

- **Calendar:** every team session on My week shows the three answer buttons, with the current answer highlighted, for each player the viewer may answer for.
- **Home:** "Are you coming?" for the next team session within 7 days that still needs an answer from the viewer's household, with the buttons right there.
- **After attendance is taken,** the family sees "Marked present" (or absent, or excused) on past sessions.

### Data

`session_participant` gains these columns:
- `rsvp` (enum `rsvp_answer`: going, maybe, not_going; null means no reply);
- `rsvp_note` text;
- `rsvp_at`;
- `rsvp_by_person_id`;
- `attendance` (enum `attendance_mark`: present, absent, excused; null means not taken);
- `attendance_at`;
- `attendance_by_person_id`;
- `rsvp_demo` and `attendance_demo` booleans, default false. Each marks its own field as demo data. A real answer clears `rsvp_demo`, and a coach's save clears `attendance_demo` on the rows it writes. *(Builder-check call: one flag can't label a row that holds a demo answer and a real mark.)*

Where demo data shows, it's labelled:
- a small "demo" tag next to a demo answer in the coach's list;
- the line "Includes demo answers" under counts that contain any;
- the line "Includes demo attendance" under the season column.

A team session uses the `participant` role row. If a person has no row, answering creates one with status `signed_up`. The status keeps its current meaning for shared skates. For team sessions the status isn't read.

### Change log

Taking attendance writes one `attendance.take` row per session saved, for example "took attendance for 18U AA practice, Dec 13 (15 present, 2 absent, 1 excused)". Answers aren't logged, the same as messages.

### Demo

- **Answers:** for team sessions in the next 14 days, about 70% of expected players get a demo answer, mostly Going with some Maybe and Can't go, and no notes.
- **Attendance:** about 90% of past team sessions in the last 30 days get demo attendance, for every expected player on those sessions, so a taken session has no blanks. The rest stay untaken.
- **Stability:** both are picked by a hash of (person, session), so they're the same after every reset.
- **The personas' households get no demo answers,** so each persona sees what to answer. That means the personas themselves, their household members, and the minors they're guardians of, the same people the forms demo leaves out.
- **Reset the demo** clears every answer and attendance mark (keeping shared-skate sign-ups as the schedule seed made them) and seeds again.

### Calls the builder settles (from the builder check)

- **Teens:** any minor who is the logged-in person may answer for themselves.
- **Notes and the nudge:** a club-wide `team.manage` holder isn't a coach for notes or the nudge, the same as the forms rule.
- **Sign-up counts:** the calendar's sign-up and host counts look only at shared skates, so rows that answers create on team sessions never show as sign-ups.
- **Reset:** it leaves shared-skate sign-ups alone, as it does today.

## Left to the builder

- Exact copy and layout, following the Teams, Calendar and Home pages.
- How many upcoming sessions the Teams tab shows.
- The attendance sheet's form mechanics.
- Query shapes.
