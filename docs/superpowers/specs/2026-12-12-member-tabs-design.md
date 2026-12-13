# Member tabs and persona dashboards

Approved in conversation, 2026-12-12.

## Intent

The WSC board is deciding whether RINQ replaces WSConnect, TeamSnap and the WordPress site. Board members explore the demo alone, without anyone presenting it. After signing in and picking a persona, each person should land on a Home built for that persona's role. A clear set of tabs then lets them see the rest of what RINQ would do, and every page has to explain itself.

## Goals

- Tabs: **Home · Calendar · Register · Account** for everyone. **Teams** appears for managers and coaches, **Club** for staff and the board.
- A Home for each persona, built from their roles:
  - **Parent (Brian):** each kid's next ice, things that need action (balance due, a skate needing a host, a program closing soon), and a "Try this" card pointing to Register.
  - **Player and manager (Bernie):** his own next ice, plus the teams he runs, with hosting and roster gaps.
  - **Staff (Jon):** club numbers, today on the rink, problems to fix (minors with no guardian, skates with no host), and a "Try this" card pointing to Club.
- **Register:** programs for the season with price and spots left. Signing up a household member creates an entitlement and puts a charge on the house account.
- **Account:** balance and standing, recent charges and payments, household members, and a pay-now button that charges nothing.
- **Teams:** for each team the person runs, a roster with guardian status and upcoming ice with hosting. Messaging is shown but sends nothing.
- **Club:** people search, divisions and teams, minors without a guardian, and a link to the whole-rink view.
- **Log-in-as page:** one "try this" line per persona.

## Non-goals

- Real payments, real messages, real email. Every money and messaging action says that it is a demo.
- New auth. Persona log-in stays as it is.
- Schema changes. The existing commerce and money tables are enough.

## Anti-goals

- Invented facts presented as real. Demo catalog and account history are synthetic, marked `details.demo = true` (offering) and `channel = 'demo'` (charges), and say so on screen.
- Real people's details in committed files. Persona names stay in data/private and the Fly secret.

## Constraints

- The Calendar tab keeps the `/schedule` URL, because `/calendar` is the public club calendar.
- Program names and prices come from `lib/club.ts` (taken from wissskating.com) where it has them. The rest are plausible and labelled as demo data.
- The live database on Fly also needs the demo catalog. A loader script runs locally and, with the user's go-ahead, against production.

## Approaches

1. **Seed synthetic commerce data and build real tabs on it (chosen).** Register and Account read and write the real tables, so the demo shows the actual model working.
2. **Static mock screens.** Faster, but nothing reacts when you click, and the board explores alone.
3. **Hide Register and Account until real billing exists.** That leaves out half of what WSConnect does today, which is the thing being replaced.

## Decisions

- Tab visibility: Teams when `managedTeams(me).length > 0`; Club when any hat has tier `governance` or `staff`.
- The whole-rink view stays in Calendar for now, with Club linking to it. This is a change from the conversation, made so the existing view isn't removed.
- Loader: `pnpm db:demo`. It is idempotent: it deletes rows marked as demo, then inserts.

## Left to the builder

Exact copy, layout within the design system's `rq-*` components, and the sample catalog contents.
