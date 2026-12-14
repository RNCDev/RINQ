# RINQ

The best rink software for operators and guests

## Run it locally

Needs Node 20+, pnpm and Postgres 16. See [db/README.md](db/README.md) for the database.

```sh
pnpm install
createdb rinq_dev && cp .env.example .env
pnpm db:migrate
pnpm db:seed        # demo data (Alex, Pat, Jordan)
# or: pnpm db:import  # the real TeamSnap export, local only (data/private/)
pnpm dev            # http://localhost:3000
```

The site opens on a development-only **log in as** page: pick a persona and you see the club as them. The personas come from `data/private/personas.json` if it exists (real people, git-ignored, for use with `db:import`), otherwise from `data/personas.example.json` (the demo seed). There are no passwords; real sign-in will use Better Auth. Log in as is switched off in production unless `RINQ_DEV_LOGIN=1` is set.

| Path | What |
| --- | --- |
| `app/` | Next.js App Router pages |
| `lib/` | Session, personas and read queries |
| `db/` | Drizzle schema, migrations, seed, import, diagrams |
| `design/` | The Rink Light design system (the app imports its CSS) |

## Demo deploy (Fly.io)

The demo runs at https://rinq-demo.fly.dev (app `rinq-demo`, Postgres `rinq-demo-db`, region iad), built from the `Dockerfile` with `fly deploy`.

- The whole site is behind one username and password, read from the `DEMO_USER` and `DEMO_PASSWORD` secrets. Visitors without the demo cookie land on the front page, the hero at `/` (`app/page.tsx`, with its parts in `app/welcome`; gate in `proxy.ts` and `lib/demo-gate.ts`). With either secret missing in production, the site answers 503. To try it locally, run `RINQ_DEMO_GATE=1 DEMO_USER=… DEMO_PASSWORD=… pnpm dev`.
- The welcome hero is one 16:10 illustration, `public/hero/wsc-rink-illustrated-bond.jpg`, adapted from a Wikimedia Commons photo by Peetlesnumber1 (CC BY-SA 4.0; the credit stays on screen). `wsc-rink-illustrated-clean.jpg` is a backup without the BOND lettering.
- The club's public pages (`/about`, `/calendar`, `/news`, `/join`, `/donate`, in `app/(public)`) are open without the demo password, like the front page. They preview a replacement for wissskating.com; their content is in `lib/club.ts`, taken from that site in December 2026. Their forms (party requests, membership applications, donations) send nothing and charge nothing.
- Once signed in and logged in as a persona, the demo starts at `/home`. The member tabs are Home, Calendar (`/schedule`; `/calendar` is the public page), Register, Account, plus Teams for people who may run a team and Club for people who may see it (`lib/nav.ts`). Each persona's Home and the log-in-as page suggest one thing to try.
- Access comes from roles and permissions, not from job titles in the code. Permissions are a fixed list in `lib/permissions.ts` (see the Club tab, search people, see house accounts, run a team, manage roles, see the change log); roles are data that board admins edit on **Club › Roles**, and each role is held for the whole club or for one group (a division covers its teams). One check, `can()` in `lib/rbac.ts`, answers every "may they?". Club admin is a built-in role that always keeps "Manage roles", and its last holder can't be removed. Every change goes in the **Change log** (`audit_event`). Default roles and their permissions are in `lib/roles-defaults.ts`; the seed, the import and Reset apply them. `pnpm db:rbac:check` checks it all.
- **Messages** has a chat for every team, program and level you (or your children) belong to, a private thread with the club office, and club announcements. Coaches and managers can post announcements and pin or remove messages in their groups; club staff answer the office threads from a shared inbox, where a thread is "Waiting" until someone replies. Pages refresh every few seconds; nothing is emailed or texted. Rules are in `lib/messages.ts`, checked by `pnpm db:messages:check`.
- **Forms** (Account › Forms): the liability waiver, code of conduct, medical and emergency form, and photo release, signed each season; guardians sign for kids. Missing forms never block registering: the coach's roster and Home flag them. Guardians choose, per child, whether coaches see medical details; emergency contacts always show to the child's coaches. Board admins edit and publish new versions on **Club › Forms**, and every look at someone else's medical details goes in the change log. The text is marked sample text, and the demo never seeds medical details. Rules are in `lib/forms.ts`, checked by `pnpm db:forms:check`.
- **Are you coming?** (Calendar › My week and Home): families answer Going, Maybe or Can't go for team practices and games, with an optional note, until the start; guardians answer for kids. The team's coaches see who's coming on **Teams**, nudge the no-replies in the team chat, and take attendance on a sheet from 30 minutes before the start to 7 days after; the roster shows each player's season attendance. Taking attendance goes in the change log. Rules are in `lib/rsvp.ts`, checked by `pnpm db:rsvp:check`.
- **Public skating tickets**: Friday night, Saturday afternoon and holiday public skating are sessions on the rink schedule (`lib/public-skating.ts`, made on first use; sample blocks that clash on the main rink move later). Anyone past the demo password buys tickets from the public Calendar with a name and email and gets a ticket page with a QR code; a logged-in member gets the member price (a 0–100% discount on admission, free by default) for each member of their household. Staff with "Sell tickets" use the **Front desk** tab: headcount, check in by code (a barcode scanner types it), walk-ins, member check-in and voids. Club admins set prices, member discount and capacity per series, with per-session changes, on **Club › Tickets**. Strangers on the public site still see "tickets at the door". Nothing is charged or emailed. Rules are in `lib/tickets.ts`, checked by `pnpm db:tickets:check`.
- **Export to QuickBooks**: **Club › Accounting** (permission "Export to QuickBooks", Club admin by default) shows what RINQ would post for a date range and downloads three files QuickBooks Online imports: `journal.csv` (accrual journal entries; house-account charges to A/R, payments by method, tickets sold ahead deferred until the skate day), `transactions.csv` (one row per money event marked Accrual, Cash or Both, so revenue can be analysed on either basis; a payment pays the oldest charges first) and `customers.csv`. Each category and balance-sheet role maps to a QuickBooks account name. File names carry the dates (`journal-2026-11-14-to-2026-12-13.csv`) and `-DEMO` when demo money is in them, and demo entries start `DEMO-`. Ranges end yesterday at the latest; a range that overlaps an earlier journal export is warned about. Every download and mapping change goes in the change log. Rules are in `lib/accounting.ts` (pure) and `lib/accounting-data.ts`, checked by `pnpm db:accounting:check`.
- Database migrations run on Fly before each release (`release_command` in `fly.toml`, `db/migrate-prod.mjs`).
- Register and Account run on synthetic data from `pnpm db:demo`: a program catalog (names from wissskating.com, made-up prices) and a small house-account history for each persona. Every row is marked as demo, so a rerun replaces it; `pnpm db:demo:check` checks the loader and the registration rules. Registering and paying change only the database: nothing is charged or sent. Closing dates stay a fixed number of days ahead of today, so the demo doesn't go stale. "Reset the demo" on the log-in page reloads it, undoes role changes made on Club › Roles and puts Messages back to a few posts from the club office and Forms back to version 1 with demo signatures, replaces RSVP answers and attendance with demo ones (marked as demo, and none for the personas' families), puts ticket prices back with anonymous "Demo guest" sales, and puts the QuickBooks account names back and clears the export history; it only appears where the database is `rinq_dev` or is named in the `RINQ_DEMO_DB_OK` secret.
- In `.env`, put a backslash before any `$` in `DEMO_PASSWORD` (`\$`): Next.js expands `$NAME` in `.env` files. Fly secrets are not expanded.
- "Log in as" is switched on with `RINQ_DEV_LOGIN=1`. The persona list comes from the `RINQ_PERSONAS` secret (the JSON in `data/private/personas.json`), so no private file goes into the image.
- The database is a copy of the local import. To refresh it, dump `rinq_dev`, then restore it over a `fly proxy 15432:5432 -a rinq-demo-db` tunnel. To add only the demo catalog, run `DATABASE_URL=… RINQ_DEMO_DB_OK=<dbname> pnpm db:demo` over the same tunnel.
