# RINQ database

Postgres + [Drizzle ORM](https://orm.drizzle.team). The schema lives in `db/schema/`, one file per area. The diagrams are in [SCHEMA.md](SCHEMA.md), generated from the schema.

## Run it

```sh
createdb rinq_dev                 # once; Postgres 16 locally
cp .env.example .env              # DATABASE_URL=postgres://localhost:5432/rinq_dev
pnpm install
pnpm db:migrate                   # apply db/migrations
pnpm db:seed                      # wipe and load Wissahickon + the Alex case (rinq_dev only)
pnpm db:import                    # or: wipe and load the real TeamSnap export (see below)
pnpm db:schedule                  # regenerate the SAMPLE ice plan for the imported teams
pnpm db:demo                      # add the demo program catalog and house-account history (synthetic, marked)
pnpm db:accept                    # run the acceptance queries
pnpm db:studio                    # browse the data at https://local.drizzle.studio
```

Changing the schema:

```sh
# edit db/schema/*.ts, then
pnpm db:generate --name <what_changed>   # writes a new SQL migration
pnpm db:migrate
pnpm db:diagram                          # refresh SCHEMA.md
pnpm db:check                            # migrations consistent, SCHEMA.md current
pnpm typecheck
```

`db:seed` truncates every table, so it refuses any database other than `rinq_dev`. To allow another, set `RINQ_DESTRUCTIVE_OK_DB`.

## How it is modeled

It follows the revised core in [doc 02](../docs/Wissahickon%20Rink%20modeling/02-generalized-model.md) plus the family model in [auth-and-families](../docs/platform/auth-and-families.md).

| Area | Tables | Idea |
| --- | --- | --- |
| Tenancy | `organization` | The club is the tenant. Every table has `organization_id`. |
| Tenancy (cont.) | `external_ref` | Where a row came from in another system (a TeamSnap team id), so imports can rerun without duplicates. |
| Messages | `conversation`, `message`, `conversation_read` | A conversation is a group's chat, one person's thread with the club office, or the club's announcements. Who may read, post, announce, pin and remove comes from roles (`lib/messages.ts`). Reset the demo replaces every message with a few from the club office. |
| Forms | `form_document`, `form_version`, `form_signature`, `medical_record`, `emergency_contact` | Four documents per club, each versioned; a signature is a version, a season, a typed name and who signed (the person or a guardian). Medical details and up to three emergency contacts per person. Who signs, edits and sees what is in `lib/forms.ts`; every look at someone else's medical details is logged. Reset the demo puts back version 1 and demo signatures for most players, and never seeds medical details. |
| Tickets | `ticket_series`, `ticket_override`, `ticket_order`, `ticket_line` | Public skating sessions belong to a series (`allocation.ticket_series_id`) with admission, rental, member discount and capacity; a session can override any of them. Orders stand alone (guests have no house account): a code, a buyer, lines priced when sold, a total, online or door, and valid, checked in or void. Rules are in `lib/tickets.ts`. Reset the demo puts prices back and seeds anonymous demo sales. |
| Accounting | `accounting_mapping`, `accounting_export` | How RINQ's revenue categories and balance-sheet roles map to QuickBooks account names (a row only where the default was changed), and which date ranges were downloaded, so an overlapping journal export can be warned about. Rules are in `lib/accounting.ts`. Reset the demo clears both. |
| Change log | `audit_event` | Who changed what and when, with before and after. Written by Club › Roles (`lib/roles-admin.ts`), message moderation, form publishing, medical looks, taking attendance, ticket voids, ticket price changes, QuickBooks downloads, account mapping changes, house-account standing changes (made by RINQ) and the facility: layout edits, closures and reopenings, work orders (maintenance ones made by RINQ), readings and locker room changes; cleared by Reset the demo, which then logs the personas' standing again. |
| Who | `person`, `contact_point`, `household`, `household_member`, `guardianship`, `person_group`, `group_member`, `role_type`, `role_permission`, `role_assignment`, `external_org` | One person, many roles. A role is a set of permissions (keys in `lib/permissions.ts`) that board admins edit on Club › Roles. Groups (programs, teams, levels, committees) are the unit everything else targets. A role is scoped to a group or the whole club. |
| Where | `facility`, `space_type`, `space`, `sport`, `season` | Spaces are typed and splittable: a half rink's parent is the full rink. |
| When | `allocation_plan`, `allocation`, `allocation_owner`, `scheduled_session`, `session_eligible_group`, `session_participant`, `ice_trade` | The plan holds recurring blocks; blocks produce dated sessions. A session can be tentative until enough hosts and sign-ups. On team sessions (`program` blocks), `session_participant` also holds the family's answer (`rsvp`, note, who and when) and the coach's attendance mark, each with its own demo flag; those rows never count as sign-ups. Rules are in `lib/rsvp.ts`. |
| Buy and hold | `offering`, `price`, `entitlement` | One catalog. Every right (membership, pass, punch card, registration, guest pass, contract) is an entitlement. |
| Money | `billing_account`, `charge`, `invoice`, `payment`, `billing_notice` | House account per household or outside org. Charges → monthly invoice (issued on the billing day, due 14 days later) → payment, oldest invoice first. Standing and the reminders and pause notices sent (one per account, kind and day) are worked out by catch-up in `lib/billing-data.ts` whenever a page shows an account; rules are in `lib/billing.ts`. Reset the demo clears invoices and notices and gives the personas good, reminded and paused accounts. |
| Operations | `equipment`, `equipment_reading`, `maintenance_plan`, `work_order`, `work_order_note`, `closure`, `locker_assignment` | The building's plant and upkeep. Equipment sits in a room and lists the readings it takes, with their normal range; maintenance plans come due by days or engine hours and open a work order. Work orders are numbered per club. A closure takes a room (and its halves, and the rink above a half) out of service for a window or until further notice: the sessions inside are cancelled, tickets voided, and each affected person messaged once. Locker assignments give a team a room for a session. Room positions on the floor plan are in `space.attributes` (floor, x, y, w, h on a 625 × 348 grid, and `key`, the room's original name). Rules are in `lib/facility.ts`, applied in `lib/facility-data.ts`. |
| Rules | `policy` | Each club's rules as versioned JSON settings. |

Conventions:

- Keys are uuids. Money is integer cents. Times are `timestamptz`; recurring times (`allocation.start_time`) are local to the organization's time zone.
- Enums are used only for state machines (statuses, kinds the code branches on). Anything a club configures, such as role types, space types and sports, is a row.
- "Exactly one of" relationships (an entitlement held by a person, household or org) are separate nullable foreign keys with a `num_nonnulls(...) = 1` check, so every reference is a real foreign key.
- Some names avoid clashes with the auth library's tables (`user`, `session`, `account`): `scheduled_session`, `billing_account`. `person_group` avoids the reserved word `group`.

## Acceptance: the Alex case

`pnpm db:accept` checks that the schema can answer what the product needs, using doc 02's Alex. Alex is a member, front desk staff, a board member, a figure skater, plays Men's hockey and Old-Timers, and is a parent of Sam (Mites). Sam lives in two households, which split the Mites fee 50/50.

- **My Week**: Alex's sessions plus Sam's, in one query, with contract ice excluded.
- **One bill**: the Rivera house account for December by person. It includes Sam's half of Mites, Sam's hot chocolate and the guest fee for Chris, whom Alex nominated.
- **Roles**: all of Alex's roles and their scopes.

## Real data: the TeamSnap import

`pnpm db:import` loads Wissahickon's TeamSnap export into rinq_dev in place of the demo seed. TeamSnap has rosters but no ice times, so the import ends by running `db/sample-schedule.ts`, which invents a weekly plan (one allocation_plan named "Sample ice plan (generated)") and dates it across the season. Rerun it alone with `pnpm db:schedule`. The export holds real people's details, including minors, so:

- The CSVs go in `data/private/` (`teamsnap-roster.csv`, `teamsnap-members.csv`). That folder is git-ignored. Never commit them.
- The script prints counts only, never names.

It is not meant to be complete. Anything doubtful is skipped and counted:

- Guest placeholder rows, vendor accounts and rows without a name.
- People with conflicting birthdates, impossible ages, adults on youth rosters or children on senior rosters.
- Manager and owner roles where the team isn't clear.

Spelling variants of one person ("Tom" / "Thomas", same email and last name) are merged. Minors get guardians from the contact columns, or from an adult whose email is on their row. Households form around shared guardians, so siblings end up together. Each household gets a house account.

The acceptance checks (`pnpm db:accept`) run against the demo seed, not the import.

## Deferred on purpose

These are not modeled yet. Each fits onto the current core without reshaping it.

- Assets, maintenance and work orders (Zamboni, compressors, ice depth readings)
- Staff shifts and timesheets
- Waivers, medical forms, certifications (SafeSport, USA Hockey registration)
- Communications: messages, lists, marketing
- Audit log and the allocation plan's change history
- Ice contract terms (deposits, cancellation windows), beyond the hourly rate
- Inventory for products, and point-of-sale devices
- Games, opponents, officials and league standings
- Lockers as a space, versus a locker rental entitlement
- Auth tables (`user`, `session`, `account`, `verification`), which arrive with Better Auth. A Better Auth user will link to a `person`; `contact_point` holds emails and phones as contact details only, never logins.

## Open questions

1. **One entitlement table, or one per kind?** Now it's one table with nullable columns (`uses_remaining`, `waitlist_position`) and `details` JSON. That is simple, but punch cards and contracts may want their own tables.
2. **Splittable spaces blocking each other.** Booking the full rink should block both halves, and booking a half should block the full rink. This is not enforced in the database yet. Options: an exclusion constraint on a "space footprint", or a check in the app.
3. **More than one site per club in v1?** `facility` allows it. Nothing else assumes one site, but nothing has been tested with two.
4. **One person across clubs.** A person row belongs to one organization. Someone who skates at two RINQ clubs would be two people with the same login. Is that acceptable?
5. **Who pays for a split-household child?** Sam's registration has no single billing account. The seed posts one charge per household from `billing_share_bp`. Is a split like that set per child, or per charge?
6. Open questions already in docs 01 and 02 (guest limits, aging enforcement, mediation rules) are stored as `policy` settings for now.
