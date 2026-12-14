# Public session tickets

## Why

The club sells public skating tickets at the door only. The board wants to see two things a replacement could do: **sell tickets ahead of time** to anyone, and **get people through the door faster**. Members already skate free ("free admission to every public skating session" is part of membership), and the board wants that kept and made flexible: **a member discount from 0% to 100% on any ticketed session**.

Board members explore the demo on their own. They must be able to buy a ticket as a stranger would (no log-in), buy one as a member (persona log-in) and see the member price, and work the front desk as staff.

## Goals

- Public skating sessions are real sessions on the rink schedule, so staff see them next to team ice and tickets count against a capacity.
- Anyone buys tickets online for a specific session without an account, and gets a ticket page with a code.
- A logged-in member gets the member price for each skater in their household who's a member.
- Staff at the front desk check people in by code (typed or scanned), sell walk-ins, look up members, and see the headcount.
- Staff set prices and the member discount per series (all Friday nights) with an override per session.

## Non-goals

- Real payment. As elsewhere in the demo, "paying" changes only the database: no card is charged and nothing is emailed. The ticket page says the email would be sent.
- Refunds by the buyer. Staff can void an unused order at the front desk; that's all.
- Tickets for lessons and Learn to Play (registered programs, not tickets) and off-site events (the Golf Classic stays a news item).
- Camera scanning in the browser. Front-desk barcode scanners type the code and press Enter, so a code box that keeps focus is enough.
- Putting ticket sales on members' house accounts. Orders stand alone (see Approaches).

## Anti-goals

- **Made-up purchases attributed to real people.** Demo orders use the buyer name "Demo guest", are flagged demo, and no member (real or persona) gets seeded tickets.
- **Anyone claiming a member's discount by typing their email.** The member price needs a log-in.
- **Overselling.** Online and door sales share one capacity; nobody can sell past it.
- **A ticket page that leaks.** Codes are long and random, and the ticket page shows the buyer's first name only, never the email.
- **A real member of the public "buying" a ticket.** The public site is open to anyone without the demo password. Buying and ticket pages sit behind the demo password (see Behind the demo password), so a stranger can't get a QR code for a real Friday night or fill a session to Sold out.

## Approaches

1. **Public sessions on the rink schedule (chosen).** Public skating becomes `public` allocations (the schedule already has that kind) generating dated sessions; the public Calendar reads them; tickets attach to sessions. Costs moving the sessions out of `lib/club.ts` and teaching the schedule seed and reset to make them.
2. Keep them as website text and key tickets by made-up ids like `fri-2026-12-18`. Cheaper, but public skating stays off the rink calendar, there's nothing to hold capacity, and a moved session orphans its tickets.
3. A ticket product with no session, like a punch card. Simplest door, but you can't buy for a night, which is what "sell ahead" means.

The member chose 1, and chose to keep buying behind the demo password. For buyers, they chose **guest checkout** (name and email, no account) over members-only or a separate member ticket. For the discount, they chose **per series with a per-session override** over per-session only or one club-wide number.

## What it does

### Sessions and prices

- The public sessions in `lib/club.ts` (Friday night 8:30–10:30 pm, Saturday afternoon 12:45–2:15 pm, holiday afternoons 12:30–2:30 pm on the listed days, which replace that Saturday's session) become `public` allocations on the main rink for their date ranges, generating sessions. Lessons and Learn to Play stay as website text.
- **Closed days** *(my call)*: the holiday afternoons run on every day the club announced, Dec 31 included. Friday nights on Dec 25 and Jan 1 are generated as cancelled with the reason "Club closed for the holiday", matching the schedule seed's closed days, so nothing is sold for them.
- **A series is a price group, not an allocation** *(my call)*: three series, "Friday night public skating", "Saturday afternoon public skating" and "Holiday afternoons". An allocation repeats on one weekday, so the scattered holiday dates take several allocations; they all point at the one "Holiday afternoons" series, and Club › Tickets edits it once.
- Each series carries: admission price, rental price, member discount % (0–100), and capacity. Today's website prices are the defaults: $10 Friday, $8 Saturday and holidays, $4 rental. Member discount defaults to 100%. Capacity default: 200 *(my call; the real number is the rink's fire-code limit)*.
- A session can override the member discount, the prices and the capacity. Blank means the series value.
- **Skaters under 4 are free** (current policy) and count toward the headcount and capacity.
- The member discount applies to admission only. Rentals are full price for everyone *(my call)*.

### Who's a member

A person is a member for a session if any of these hold *(my call)*:
- the club records them as a member (`person.lifecycle_stage = 'member'`). Nearly every imported person is recorded this way but holds no membership entitlement, and the rest of the app already calls them members; without this, almost every real name at the front desk would come up "not a member";
- on that day they hold an active membership entitlement;
- they're in a household that holds, or has a member who holds, an active *family* membership (family memberships can be held by the household itself or by a person).

### Buying online

- The public Calendar shows a **Buy tickets** link on each ticketed session with seats left, or **Sold out**. Past and cancelled sessions sell nothing. Sales close at the session's end *(my call; a late arrival can still buy)*.
- The ticket form: number of skaters, number under 4, number of rentals, buyer name and email, and a total. "Pay" creates the order and goes to the ticket page.
- **Logged in as a member**: the form lists each person in their household with a tick box, priced at the member price for members and full price for the rest, plus a count for guests they bring at full price. The order records which people it's for.
- Limits: at most 20 tickets per order *(my call)*; a name and a well-formed email are required for guests.

### The ticket page

`/tickets/<code>`, behind the demo password. Shows: the session, date and time, what was bought, the total, the buyer's first name, a QR code holding the code, the code in large type, and its state (valid, checked in at a time, or void). A line says that in the real system it would be emailed.

### Front desk

A **Front desk** screen for staff with the new permission:

- **The session**: the current or next ticketed session today (pick another from today's list), with its headcount: sold, checked in, capacity, seats left.
- **Code box**, focused on load: type or scan a code and press Enter. A valid unused order checks in (all its people at once) with a green confirmation listing what it covers. An order already checked in shows when, in amber. A void order, an unknown code, or a code for another session says so in red and checks nobody in.
- **Walk-in**: the same counts as the online form (plus "member" lookups), sold at the desk with the channel "door". It checks in at once.
- **Member lookup**: search by name; a member is checked in free (or at the member price if the discount is under 100%) as a door order tied to them.
- **Void**: an unchecked-in order can be voided, which frees its seats and goes in the change log.

### Setting prices

A **Club › Tickets** screen for holders of the manage permission: the list of ticketed series with their four values, editable, and below each the upcoming sessions where an override can be set or cleared. Changes go in the change log. A change never re-prices an order already sold.

### Permissions

- `tickets.sell` ("Sell tickets"): the Front desk screen. Club-wide only. Default roles: front desk, club staff, club admin.
- `tickets.manage` ("Set ticket prices"): Club › Tickets. Club-wide only. Default role: club admin.

The staff persona (a club admin) gets both, so the board sees both screens.

### Behind the demo password

The member chose this. In production the public pages (`/about`, `/calendar`, `/news`, `/join`, `/donate`) stay open to anyone, and must not mislead a real visitor:
- The public Calendar shows ticketed sessions with a **Buy tickets** button (or Sold out) to everyone. The buy form, checkout and ticket pages are not public paths: clicking Buy without the demo password goes to the log-in page and comes back after.
- Whether someone is logged in as a persona or has only entered the demo password, they can buy as a guest. Only a persona log-in gives member prices.
- The wording "no online sales" on the Calendar and Visit pages changes to "Buy online or at the door" **only for someone past the demo password**. Strangers see today's wording. News posts are the club's past announcements and stay as written.

### Demo data and reset

- The schedule seed makes the public allocations and sessions. Where a sample block clashes with public skating on the main rink, the sample block moves (public skating is the club's real schedule; the sample blocks are made up).
- Reset the demo removes all orders and re-seeds demo sales on upcoming ticketed sessions for the next 14 days: online and door orders from "Demo guest", flagged demo, filling about 20–60% of capacity, picked by a hash so they're stable. Past sessions in the last 14 days get demo orders all checked in, so the Front desk and any later report have history. No orders for any member.
- Reset also puts series values back to the defaults and clears overrides.

## Data (the builder's to shape, within these lines)

- Orders need their own record, because guests have no person or house account and every `charge` and `payment` needs a billing account. An order holds: session, code, buyer name and email (guests) or buyer person (members), channel (online or door), lines (admission, under 4, rental, member admission per person), each with unit price and discount applied, total, status (valid, checked in, void) with when and by whom, and a demo flag.
- Series values can live on the existing `offering` (kind `ticket`) and `price` tables or in a small dedicated table; session overrides in a small table keyed by session. The builder picks, keeping the accounting export (next project) in mind: totals per order, channel, and date must be easy to sum.
- Capacity checks happen in the same transaction as the insert, so two buyers can't both take the last seat.

## Left to the builder

- Page layouts, following the existing public site and member app styles.
- The QR library (a small, maintained one that renders SVG on the server).
- Code format (random, at least 10 characters, no look-alike letters).
- Where the Front desk lives in the nav (its own tab for `tickets.sell` holders is the natural place).
- A `db:tickets:check` script in the style of the other checks, and smoke cases for each persona.
