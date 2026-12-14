# Facility operations: design

Status: draft, 2026-12-14. For the RINQ demo to the Wissahickon Skating Club board.

## Why

The board is deciding whether RINQ can replace WSConnect, TeamSnap and wissskating.com. None of those, nor
any platform in our research (docs/research/comparison.md), models the building: the plant that makes the
ice, the rooms, and the work that keeps both running. Wissahickon runs on 1950s refrigeration kept alive with
custom-machined parts, and its homepage says the rink is closed because the Zamboni broke. The demo should
show that when something breaks, RINQ knows, the schedule knows, and the families who were going to skate
find out without anyone making phone calls.

## What the board sees

1. **Facility** page: both floors of the building side by side in isometric 3D, drawn from the architect's
   plans. Each room is colored by its state now: fine, in use, open work order, out of service (closed).
   Clicking a room shows what's happening in it: tonight's locker room assignments, a lounge rental, open
   work orders, the latest plant readings, and any closure.
2. **Work orders**: anyone reports a problem from a room's panel ("women's room sink leaking"). Staff
   triage, assign, add notes and costs, and close it.
3. **Closures**: staff close a space (the rink, a locker room, the lounge) for a window, from a work order or
   on their own (holiday, snow, private event). Creating one cancels every session in the window, refunds
   their public-skate tickets, and messages everyone affected, once.
4. **Equipment**: the Zamboni and compressors 1 and 2, with readings (brine supply and return, oil pressure,
   ice temperature, engine hours) and recurring maintenance that opens work orders when due.
5. **Locker room allocation**: locker rooms are assigned automatically from the ice schedule, and staff can
   change an assignment.

## Goals

- The building view is the front door to all of it, and it looks like the real building.
- A closure does the three things the office would otherwise do by hand: cancel, refund tickets, tell people.
- Everything a person changes goes in the change log.

## Non-goals

- Refunds or credits for programs and contract ice. The office handles those case by case (user's call).
- Un-cancelling sessions when a closure ends early. Staff re-add sessions; the messages already went out.
- Real sensor feeds, vendor portals, purchase orders, inventory, or a parts catalog.
- Email or SMS. Guests who bought tickets with only an email get the refund; the message is shown as
  "In the real system this would also be emailed", as on invoices.
- Photos on work orders.

## Anti-goals (a failure even if it works)

- A closure that messages someone twice, or messages families of a session that wasn't in the window.
- A refund on a ticket that was already used (checked in) or already void.
- A building view that claims certainty it doesn't have: rooms the plans don't label stay marked as guesses
  until someone edits them.
- A member who reports a problem being able to close the ice.

## Decisions made with the user

- Scope: plant (Zamboni, compressors), work orders, and room allocation, with a visual of both floors.
- The visual is isometric, the two floors side by side (not stacked), and the layout is editable.
  The user approved the guessed positions as a start.
- Work orders close ice and message affected families.
- An open-ended closure cancels everything until it is ended (option C, chosen over a rolling window or a required end time).
- Public-skate tickets are refunded automatically on closure; the office handles programs and contracts.
- Approach A: a closure is its own object, created by a work order or directly.

## Approaches considered

- **A. Closure as its own object (chosen).** One `closure` row (space, from, to, reason, optional work
  order). Creating it applies once: cancel sessions, void tickets as refunds, message. Supports holidays,
  weather and private events without a fake work order. Cost: ending a closure early doesn't restore
  sessions.
- **B. Closure fields on the work order.** Less to build, but a snow day needs a fake work order.
- **C. Closures computed at read time.** Reopening early is free, but every reader of sessions (schedule,
  tickets, RSVPs, Home, rosters) must learn about closures, and messages and refunds still need a moment.

## The building

Source: kd2 architects plan sets filed with the Chestnut Hill Community Association (2023 roof deck and lift,
sheet A1.0, which has key plans of both floors; 2024 locker room addition, sheet A1.0). What they show:

- The rink runs east–west. Bleachers and player benches along the north side, stairs at both ends.
- A two-storey band of rooms along the south side. Ice level, west to east: entrance and lobby, restrooms and
  the planned lift (102), pro shop (101), then rooms the plans don't label, a central restroom block, stairs,
  more unlabelled rooms. Second floor: lift, accessible WC 201, closets 204/205, storage 203, lounge 206,
  corridor 207, storage 208, and the planned roof deck (about 960 sq ft).
- An east wing: locker rooms 106 and 107, showers and a restroom (103), the planned "Club Locker Room 101"
  (an oversized double room), and the Zamboni room (to get fire suppression).
- Not labelled anywhere: the mechanical (refrigeration) room, the operations office, the kitchen, skate
  rental, the snack bar, and four of the user's six locker rooms (two of the six are women's). These are
  placed by guess and shown dashed.

Rooms the demo creates (as `space` rows, type in brackets): Main rink and its halves (exist), Bleachers
[stands], Entrance and lobby [lobby], Pro shop [pro_shop], Snack bar [snack_bar, exists], Skate rental
[rental], Operations office [office], Restrooms ice level: Men's, Women's [restroom], Locker rooms 106, 107
and four more, two of them women's [locker_room; the existing "Locker room A" is renamed], Showers [restroom],
Zamboni room [zamboni_room], Mechanical room [mechanical], Lounge 206 [lounge], Kitchen [kitchen], Storage
203 and 208 [storage], Accessible WC 201 [restroom], Club locker room and Roof deck [planned].

Each room's drawing lives in `space.attributes`: `{"floor": 1|2, "x", "y", "w", "h", "guess": bool,
"planned": bool}` in plan units (the mockup's 625 × 348 grid). Spaces without a position aren't drawn.

## Behaviour

### Facility page (`/facility`, a new top-level tab for people with "See the facility")

- Two isometric floors side by side (CSS 3D, as in the approved mockup). Legend: fine, in use, work order,
  out of service, guessed, planned.
- Room state now: **out of service** if a closure covers now; else **work order** if an open work order is
  on the room or on equipment in it, or a reading is out of range; else **in use** if a session or locker
  room assignment covers now; else **fine**.
- A room's panel: name, type, what's in it today (sessions, locker room assignments, rentals), open work
  orders, closures now and coming, equipment with latest readings, a "Report a problem" form.
- **Edit layout** (permission "Manage the facility"): flattens both floors onto a grid; drag to move, drag the
  corner to resize, double-click to rename; Save writes the positions. Renaming or moving a guessed room
  clears its guess flag. Logged.
- Members without "See the facility" can still report a problem from a simpler list of rooms (Home link).

### Work orders

- Fields: room (required), equipment (optional), title, description, priority (low, normal, urgent), status
  (open, assigned, waiting on parts, done, cancelled), assignee (a person, or an outside service company by
  name), cost when done, notes thread, reporter, timestamps.
- Anyone signed in can report; the reporter sees their own work orders and their status on the Account tab.
- Staff with "Manage the facility" see the work order list (open first, urgent first), change status,
  assign, add notes and cost, and create a closure from the work order.
- Every change is logged; the reporter gets a Club office message when their work order is done.

### Closures

- Fields: space, starts at, ends at (optional: open-ended until ended), reason shown to members, work order
  (optional), who made it.
- A closure of a space also closes its child spaces (closing the main rink closes both halves); closing one
  half doesn't close the whole sheet.
- On create, in one transaction, for every non-cancelled session on the space (or its children) that
  overlaps the window and hasn't ended:
  - set `status = 'cancelled'`, `cancelled_reason` = the closure's reason;
  - void each valid, not checked-in ticket order on it (a void is a refund in the accounting export), with
    `voided_by_person_id` = the closer;
  - collect the people to tell: the eligible groups' rostered members and their guardians, people signed up
    to the session, member ticket buyers. One Club office message per person per closure listing their
    cancelled sessions ("The rink is closed Sat Dec 20, 9 am–5 pm: the ice resurfacer is being repaired.
    Cancelled for you: Public skate 1–3 pm (your $24 ticket is refunded), U12 A practice 3:30–4:45.").
- An open-ended closure (no end yet) cancels every future session on the space, refunds their tickets and
  messages everyone once, listing them all (user's call: "cancel everything until it's ended"). The message
  says the closure has no end date yet. Sessions created later inside an open closure are cancelled the
  same way (catch-up on page view), and those families get their own message.
- Ending a closure early (setting its end) changes room state but doesn't restore sessions.
- Sessions created later inside a closure's window: the schedule refuses to place them (shown as closed).
- The schedule shows a closure as a block on the space; cancelled sessions show as cancelled with the reason.

### Equipment and readings

- Equipment: name, kind (resurfacer, compressor, other), room, and for each reading kind its unit and normal
  range: brine supply °F, brine return °F, oil pressure psi, ice surface °F, engine hours.
- Staff log readings from the equipment's panel. Out-of-range readings flag the room.
- Maintenance plans: a task with an interval in days or engine hours; when due, it opens a work order
  (catch-up on page view, like invoices, so there is no scheduler).

### Locker rooms

- Each session on the ice gets locker rooms automatically: one per owning team or group, from 30 minutes
  before to 15 minutes after; women's teams and programs prefer women's rooms; contract ice gets one; public
  skate gets none. Staff can change or add an assignment on the room panel or the session. Coaches see their
  room on the Teams tab and Home ("Locker room 106").

## Permissions

- New: "See the facility" (`facility.view`) and "Manage the facility" (`facility.manage`: edit layout,
  triage work orders, log readings, create and end closures, change locker room assignments). Club admin
  gets both; a new default role "Facilities" gets both; front desk gets "See the facility".
- Reporting a problem needs no permission.

## Demo data (Reset the demo)

- Rooms with the positions above; equipment: Zamboni (resurfacer, Zamboni room), Compressor 1 and 2
  (mechanical room), with two weeks of readings, compressor 2's oil pressure low on the latest.
- Work orders: #41 Zamboni hydraulic leak, urgent, waiting on parts, with a closure of the main rink on the
  coming Saturday 9 am–5 pm (applied, so its sessions are cancelled, tickets refunded and families messaged);
  #42 women's room sink leaking, reported by a persona, open; one done last week with a cost.
- Maintenance plan: Zamboni service every 200 engine hours (due soon), annual refrigeration service (March).
- Locker room assignments for the next two weeks of sessions.

## Constraints

- Next.js 16.5 App Router; read node_modules/next/dist/docs before using APIs. Raw SQL via postgres.js;
  Drizzle schema and migrations; check scripts `db/<x>-check.ts`; smoke scripts stay in the scratchpad.
- No real names in commits or seeded data beyond what the seed already uses.
- CSS 3D only; no 3D or canvas library.

## Left to the builder

- Table and column names, the CSS of the isometric view, plan structure and task order.
- Exact message wording beyond the example, within the app's plain-copy style.
- How the schedule draws closure blocks.

## Calls made after the builder check (Claude's, for the user to check)

- **Non-ice closures.** Closing a locker room moves its assignments in the window to a free locker room
  (else drops them) and messages the coaches of the teams moved. Closing the lounge, kitchen, a restroom or
  another room with nothing scheduled only changes its state and shows the reason; nobody is messaged.
  Lounge rentals are display text in the demo data, not a booking feature.
- **No staff "add a session" tool.** Out of scope. "Staff re-add sessions" means: in the demo, sessions a
  closure cancelled stay cancelled. The public-skating generator and the demo reset skip windows that are
  closed (they don't create sessions there).
- **Half-rink closures.** Closing one half cancels sessions on that half and on the whole rink in the
  window (a full-sheet session can't run on half-closed ice); sessions on the other half stay.
- **Women's rooms and games.** The seed has no women's teams and no games, so the automatic rule is one
  locker room per owning team or group, filling the general rooms first and the women's rooms last. Staff
  can assign any room. Two-room games are left out until the schedule has games.
- **Approved mockup:** floors-iso-v3 (side by side, edit layout). Its "More locker rooms" block becomes four
  guessed rooms.
- **Roles on existing databases:** a migration grants the new permissions, as for earlier permissions.
