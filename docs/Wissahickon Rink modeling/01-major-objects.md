# Wissahickon Rink Model: 1. Major Objects

*Draft v0.2, 2026-12-11. The domain objects RINQ needs to run the Wissahickon rink. ✅ = on the original list or confirmed with Wissahickon. ➕ = proposed, not yet confirmed. How this model generalizes to other rinks and facilities is covered in [02-generalized-model.md](02-generalized-model.md).*

---

## Wissahickon facts and decisions (confirmed 2026-12-11)

| Topic | Decision |
|---|---|
| Club type | **Members' club, and a 501(c)(3) nonprofit** (donation receipts are needed; nonprofit vendor discounts apply). Membership is central to the model: pricing, access and billing all run through it. |
| Ice | **1 sheet, year-round.** There is an annual **mid-July shutdown for capital work, about 2 weeks** (a recurring Closure linked to a CapEx project). Still modeled as a Resource, so that rinks with several sheets also work. |
| Sports | **Ice hockey and figure skating only.** |
| Non-members | Stored as **non-member Persons**. They can use the club only when a **member nominates them for a specific day** (see Guest Nomination). |
| Settlement | House Accounts are **billed and settled monthly**. Hard rule: **no balance may stay unpaid longer than half a season.** The system needs aging and enforcement: reminders first, then the **member is blocked from charging** to the account until it is paid. |
| Invoicing | Each month the member gets an **electronic invoice** they can pay several ways (card, ACH, and so on). |
| Sponsorship | **Rink sponsorship:** placements on the dasher boards and elsewhere in the rink. **Terms and costs vary** by deal. |
| Season Pass (~$1,000) | A **member buys it for themselves** for unlimited play over a season window, for example **hockey from October to March**. It is neither a guest pass nor a sponsorship. |
| Seasons | Wissahickon runs **2: Fall/Winter and Spring/Summer.** Seasons must be configurable, because other rinks use more. |
| Payments | **"Put it on my account."** Members charge purchases to a house account instead of paying cash, and the account is settled periodically. This is the main payment method on site. |
| Food | **A mix of sources** (in-house plus outside vendors). Each menu item needs a source and vendor. |
| Rink projects | **Capital expenditure (CapEx) projects.** |
| Video | **LiveBarn** already handles video. Integrate with it; don't build our own. |
| Not in place today | Public website, usage analytics, member feedback, registration. These are new capabilities, not migrations. Registration is expected to be straightforward. |
| Marketing | Requirement: **market well to families and attendees** (see section H). Today the club sends **basic email newsletters and has no social media**, so RINQ's email **replaces** the current tool rather than integrating with it, and social media is a new capability. |
| Membership intake | **By application, reviewed by a committee.** Each applicant needs **1 sponsoring member**. Membership is **capped at a single club-wide number that counts each person** (a family of 4 uses 4 slots), **so there is a waitlist**. The initiation fee is **small or zero** (configurable). |
| Calendar planning | **Program heads and board members decide the annual calendar together in August or September**, including which Groups share the mixed skates. This is after the July shutdown and before Fall/Winter begins. During the season, **program heads can change the calendar**. This makes the Annual Calendar Plan a core object. |
| Mixed skates | **Shared jointly** by the programs whose Groups are invited; no single program head owns them. **A mixed skate goes ahead as soon as one person volunteers to host it.** If nobody volunteers, it doesn't run. |
| Channels | **Email and text** are the main outbound channels. The **RINQ web app should itself be the club's main gathering place** (news, events, results, photos), instead of outside social networks. |
| Top priorities agreed | Members and households; schedule and contract ice; **safety, documents and compliance**; one catalog and house account; seasons; facility operations; teams, rosters, skill levels and waitlists; volunteers. |

---

## How the objects fit together

Most of the model hangs off five core objects:

1. **Person** (who)
2. **Resource** (what is used: ice, rooms, equipment)
3. **Booking / Time Slot** (when a resource is used)
4. **Offering** (what is sold: programs, memberships, tickets, merch, food, ice time)
5. **Transaction** (money moving)

Everything else either specializes one of these or connects two of them. For example, a **Registration** connects a Person to a Program. A **Reservation** connects a Person or Org to a Space and a Time Slot.

---

## A. People and organizations

| Object | Status | Notes / key attributes |
|---|---|---|
| **Person** | ➕ | One record per human: name, DOB, contact, emergency contacts, medical notes, photo. **One record and one login per human, no matter how many hats they wear.** For example, one person can be a member, front-desk employee, board member, figure skater, Men's Hockey and Old-Timers player, and parent of a Mites player, all at once. Each hat is a Role (see [02](02-generalized-model.md)). |
| **Household / Family** | ➕ | Guardians and minors under one billing account. This drives who can register, pay, receive messages and pick up a child. TeamSnap, LeagueApps and SportsEngine all treat the family as the unit of checkout. |
| **Member / Membership** | ✅ | **Central at Wissahickon (members' club).** The club's membership tiers (individual, family, junior, social), dues, term, renewal date, and the benefits each tier unlocks (priority registration, member pricing, locker access). |
| **Staff, in tiers** | ✅ | Board → advisors → leadership → employees → coaches → contractors. Each tier has different permissions, pay and compliance needs. Being staff is a **Role a Person holds**, not a separate kind of record, so a member who is also an employee or board member stays one Person. |
| **Group (overlapping memberships)** | ✅ | A named set of people: a team (Old-Timers), a program (Men's Hockey), a figure skating level, a committee, parents of a team, volunteers. **A person can belong to many groups at once**, and groups overlap. Example: someone plays in Men's Hockey, is on the Old-Timers team, and is eligible for several *mixed* skates that combine younger men's players with old-timers. Groups are filled **automatically** from rosters, registrations and passes where possible, or managed by hand. They drive session eligibility, Club Hub channels, messaging audiences and permissions. |
| **Role & Permission** | ➕ | Who can see or do what (front desk vs. program director vs. treasurer vs. board). Separate from the staff tier, because one person can have several roles. |
| **Guest Nomination** | ✅ | A non-member Person may come in only when a member nominates them for a specific date. Records sponsoring member, guest, date, purpose (skate, lesson, game, event), check-in status, any guest fee charged to the sponsor's House Account, and the guest's waiver. A per-guest visit cap may apply (TBD). |
| **Volunteer** | ✅ | Parent volunteer hours (scorekeeper, timekeeper, locker-room monitor), sign-ups, and required-hours tracking with buyouts. This is common in hockey clubs. |
| **Official / Referee** | ➕ | Officials for games: certifications, assignments, game fees. |
| **External Org** | ➕ | Outside teams, schools, clubs and leagues that rent ice or visit for games. They are the counterparty on contracts. |
| **Sponsor / Donor** | ✅ | Organizations or people who sponsor the rink or donate to it. Donations and fundraising campaigns matter if the club is a nonprofit (tax receipts). |
| **Sponsorship Deal** | ✅ | A deal with **variable terms and cost**. Records sponsor, start and end dates, price and payment schedule, the placements included, any perks, renewal date, and invoicing. |
| **Sponsorship Placement** | ✅ | The inventory of ad spots: dasher-board panels (by position), the ice surface, the scoreboard, the lobby, the website and app, game-day mentions. Each spot is available or sold, and linked to a Deal. This lets the club see which spots are unsold and when deals come up for renewal. |

## B. Facility and physical assets

| Object | Status | Notes / key attributes |
|---|---|---|
| **Ice Sheet** | ✅ | Dimensions (NHL/Olympic), surface type and condition, capacity, boards and glass, lighting, scoreboard, whether it can be split (half-ice, cross-ice), seasonal availability (indoor vs. outdoor, ice-in and ice-out dates). |
| **Ice Maintenance Log** | ➕ | Resurfacing schedule between sessions, ice depth and temperature readings, edging, paint and logos, refrigeration-plant readings. Resurface windows block time on the schedule. |
| **Facility Space** | ✅ | Locker rooms, storage, event and party rooms, bathrooms, kitchen, pro shop, lobby, stands. Each has capacity, amenities, and whether it can be booked. |
| **Equipment / Asset** | ✅ | Everything the rink owns, tagged **capital** (refrigeration plant and compressors, chiller, condenser, ice resurfacers, edger, dehumidifiers, HVAC, boilers, generator, scoreboard, boards and glass) or **operating** (nets, rental skates, sharpener, AV). Covers make and model, serial number, install date, purchase cost, expected life, warranty, depreciation, and the location (Facility Space) it belongs to. |
| **Equipment Log** | ✅ | Time-stamped operating readings per asset: compressor pressures and temperatures, brine and glycol temperatures, ammonia detector checks, resurfacer engine hours, fuel and propane levels, blade changes. Records who logged each reading, and flags out-of-range values. Feeds compliance and helps predict failures. |
| **Preventive Maintenance Plan** | ✅ | Recurring tasks per asset (oil changes, blade sharpening, belt checks, annual refrigeration service, inspections), triggered by calendar date or by usage (engine hours). Generates Work Orders automatically. |
| **Service Provider ("fixer")** | ✅ | The outside technicians and companies: refrigeration contractor, resurfacer dealer, HVAC, electrician, plumber, scoreboard vendor. Covers what they service, certifications (e.g. refrigeration or ammonia licensing), insurance certificates on file, rates, after-hours and emergency contacts, response-time commitments, and service contracts with renewal dates. |
| **Service Record** | ✅ | The full history of each visit or repair: asset, provider, problem, fix, parts, cost, downtime, invoice, and follow-ups. Answers "how much have we spent on this compressor?" and "repair or replace?" |
| **Spare Parts Inventory** | ➕ | Critical spares kept on hand (resurfacer blades, belts, filters, gaskets), with reorder points and supplier links. Separate from retail inventory. |
| **Locker (rentable)** | ➕ | Season locker rentals assigned to members or teams. This is a small object, but people ask for it constantly. |
| **Maintenance / Work Order** | ✅ | Ticketed repairs ("bathroom 2 leaking", "resurfacer blade"), either reported by anyone or generated by a Preventive Maintenance Plan. Records assignee (in-house staff or a Service Provider), priority, cost, linked Asset or Space, and any ice or space downtime, which blocks the schedule. |
| **Rink Project (CapEx)** | ✅ | Capital projects such as new boards, a roof, a refrigeration upgrade or renovations. Each records budget vs. actual, timeline, vendors and Service Providers, board approvals, funding source (reserves, assessment, donations, loan), and the Assets it creates or replaces. |
| **Compliance & Safety Record** | ➕ | Ammonia and refrigeration inspections, fire and occupancy limits, AED and first-aid checks, health inspections for the kitchen, insurance certificates. |

## C. Scheduling and time

| Object | Status | Notes / key attributes |
|---|---|---|
| **Season** | ✅ | Configurable per rink. Wissahickon uses 2 (Fall/Winter, Spring/Summer); others may use 3, 4 or more. Almost every program, membership, contract and price belongs to one. |
| **Time Slot / Ice Slot** | ➕ | The atomic unit of the schedule: a resource (sheet or half-sheet), start and end time, buffers for resurfacing. Everything else books slots. |
| **Annual Calendar Plan** | ✅ | **The club's yearly ice plan.** **Program heads meet with board members** to decide how the single sheet's time is divided across programs and Groups for the year: Men's Hockey, Old-Timers, mixed skates, figure skating, learn-to-skate, the July shutdown, events. The plan has versions (draft → under review → approved → published), proposals from each program head, an owner per block, and board approval. Once published it **generates the recurring Time Slots and Session Eligibility** for both seasons. Planning happens in **August or September**. After the plan is published, **program heads make in-season changes** (move, cancel or add sessions; change which Groups are invited). Each change is logged against the approved plan with who made it and why. Affected members are notified automatically. Program heads change **their own blocks**; ice owned by another program moves only through an **Ice Trade**. |
| **Ice Trade** | ✅ | **How program heads resolve ice conflicts and swap time with each other.** One program head **offers a trade** to another: give block X in exchange for block Y, or simply release or request a block. The receiving head can **accept**, **decline**, or **ask the board to mediate**. If mediation is requested, board members review both sides and decide. When a trade is accepted or decided, it updates the affected Time Slots and Session Eligibility, logs the change against the Annual Calendar Plan, and notifies the affected Groups. Status: offered → accepted / declined / in mediation → resolved. |
| **Space Reservation** | ✅ | A booking of a Space or Sheet by a person, team or external org: rental, practice, party. |
| **Ice Contract / Allocation** | ➕ | Recurring seasonal blocks sold to teams, schools and clubs ("Tuesdays 6–7pm, Oct–Mar"), with rates, deposit, cancellation terms and invoicing. This is usually the rink's biggest revenue line, and none of the researched competitors handle it. |
| **Staff Shift** | ➕ | Staff scheduling, time clock, coverage (front desk, ice crew, food service), and payroll export. |
| **Closure / Blackout** | ➕ | Weather, holidays, maintenance and events that cancel or move bookings, and trigger messages and refunds. |

## D. Programming

| Object | Status | Notes / key attributes |
|---|---|---|
| **Program** | ✅ | The umbrella: learn-to-skate, hockey leagues, figure skating, clinics, camps, adult hockey. Wissahickon runs only **ice hockey and figure skating**; the sport should be a configurable attribute so other rinks can add more. |
| **Program types** | ✅ | One-time, recurring, games, leagues, special coaching events. Add **drop-in sessions** ➕: public skate, stick & puck, freestyle and figure ice, adult pickup. These have capacity limits and walk-up sales. |
| **Team & Roster** | ➕ | Teams inside a league or program: players, coaches, jersey numbers, positions, level and age group. Roster membership is **many-to-many**: one player can be on several teams across programs (e.g. Men's Hockey and Old-Timers). Each team is also a Group. |
| **Session Eligibility** | ✅ | Rules for who may attend a session, written in terms of Groups. A **mixed skate** is open to several groups at once (e.g. "Men's Hockey ∪ Old-Timers"), is **jointly owned** by those programs, and is **confirmed only once one volunteer signs up to host it**. It is cancelled, with a notice to its Groups, if nobody has volunteered by a set cutoff. Rules can also use age, skill level, an active Season Pass, guest nominations and capacity. A member sees every session they're eligible for in one combined schedule. |
| **Game / Event** | ✅ | Home and away teams, sheet and slot, officials, score, period-by-period results. |
| **Stats** | ✅ | Player and goalie stats, standings, (figure) test and competition results. |
| **Attendance / Check-in** | ✅ | Per session and per person. Feeds punch passes, billing and safety (who is on the ice). |
| **Skill Level / Progression** | ➕ | Learn-to-skate badge levels, figure skating test levels, hockey evaluations and tryouts. Used to decide who is eligible for which program. |
| **Waitlist** | ➕ | For full programs, sessions and lockers, with automatic promotion and payment links. |
| **Ticket** | ✅ | For games and shows: seat or GA, delivered to the phone, transferable, scanned at the door, refundable. |

## E. Commerce and money

| Object | Status | Notes / key attributes |
|---|---|---|
| **Product Catalog / Price** | ➕ | One catalog for everything sellable (programs, memberships, ice time, merch, food, rentals, sharpening), with member vs. non-member pricing, early-bird pricing, sibling discounts and promo codes. |
| **On-site Store (POS)** | ✅ | Pro shop sales, inventory counts, vendors, purchase orders, prices, payments at the counter. |
| **Online Store** | ✅ | The same inventory as the POS, plus shipping or in-store pickup. Custom team apparel, pre-orders. |
| **On-site Food (Concessions)** | ✅ | Menu, recipes and costing, perishable inventory, kitchen orders, health compliance. Wissahickon has **mixed sources**, so each item records its source (in-house kitchen or outside vendor), who gets the revenue (club, or a vendor split or commission), and settlement with the vendor. Members charge food to their House Account. |
| **Vendor / Supplier** | ✅ | Vendors for the store, food and maintenance, with contacts, terms and contracts. |
| **Registration** | ✅ | A person signing up for a program, membership or season: form answers, waivers, eligibility checks, payment plan. |
| **Payment / Transaction** | ✅ | Card, ACH, cash, wallet. Includes refunds, chargebacks and processor fees. |
| **House Account ("put it on my account")** | ✅ | The main payment method at Wissahickon. Each member household has a running account that store, food, guest fees, lockers and programs are charged to, at the counter or in the app. It covers spending limits, which household members are allowed to charge, a **monthly electronic invoice** the member can pay several ways, aging against the half-season limit, and an automatic **charging block** when a balance passes that limit. Outside orgs get the same kind of account for ice contracts. |
| **Payment Plan** | ➕ | Installments for expensive programs and dues. |
| **Season Pass** | ✅ | Unlimited participation in a sport or session type for a set window (e.g. **hockey, Oct–Mar, about $1,000**). Records member, sport and eligible session types, valid from and to, price (configurable), and the charge to the House Account. Each check-in under the pass is recorded, so usage can be measured even though the member pays a flat price. |
| **Credits, Passes, Gift Cards** | ➕ | Punch cards ("10 public skates"), season passes, gift cards, account credit from cancellations. |
| **Financial Aid / Scholarship** | ➕ | Applications, approvals and discounts applied at checkout. |
| **Ledger / Accounting Export** | ➕ | Revenue by category, sales tax, deferred revenue for prepaid programs, export to QuickBooks or Xero. |

## F. Communication and documents

| Object | Status | Notes / key attributes |
|---|---|---|
| **Message / Channel** | ✅ | Staff-to-member, coach-to-team, broadcast, 1:1. Channels: email, SMS, push, in-app. |
| **Communication Preference / Opt-in** | ✅ | Per channel and per topic (marketing vs. operational vs. emergency). Required for SMS (TCPA) and email (CAN-SPAM). |
| **Notification / Alert** | ➕ | Automated sends (schedule change, closure, payment due, waitlist spot open), as opposed to human-written messages. |
| **Waiver & Document** | ➕ | Liability waivers, photo releases, medical forms, code of conduct, all versioned, with signatures tied to Person and Season. |
| **Certification / Clearance** | ➕ | Coach and staff background checks, SafeSport training, CPR, coaching certifications, governing-body memberships (USA Hockey, US Figure Skating), with expiry tracking. |
| **Incident / Injury Report** | ➕ | Who was involved, when, where, witnesses, follow-up, concussion return-to-play. |
| **Lost & Found** | ➕ | Small, but every rink deals with it. |

## G. Platform and cross-cutting

| Object | Status | Notes |
|---|---|---|
| **Access / Check-in Credential** | ➕ | Member card or QR code for the front desk, door access and locker rooms. |
| **Website / Public Pages** | ➕ | Public schedule, program catalog, live scores. Competitors bundle a site builder; decide whether we do. |
| **Media** | ✅ | Photos, plus game video through a **LiveBarn integration** (link games and sessions to recordings and streams; no in-house video). |
| **Survey / Feedback** | ✅ | Post-program surveys, NPS, suggestion box. *Not in place at Wissahickon today.* |
| **Report / Dashboard** | ✅ | Ice utilization %, space and amenity usage, revenue per ice hour, program fill rates, member retention, House Account aging. *Not in place at Wissahickon today.* |
| **Audit Log** | ➕ | Who changed what. Needed for money, permissions and minors' data. |
| **Integrations** | ➕ | Governing-body roster validation, accounting, payment processor, calendar feeds (iCal), payroll. |

## H. Marketing and growth (families and attendees)

Wissahickon is a members' club, so marketing has two jobs: **keep and grow current households** (renewals, more programs, Season Passes, guests), and **turn outsiders into members** (guests, spectators, ticket buyers, families who came to a learn-to-skate or a game). Every non-member Person who touches the rink is a potential lead.

| Object | Status | Notes / key attributes |
|---|---|---|
| **Contact / Lead** | ✅ | Any Person not yet a member: guests, ticket buyers, spectators, open-house sign-ups, website inquiries. Records source (guest nomination, ticket, event, referral, web form), interests (hockey or figure, child ages), the member who referred them, and stage (new → engaged → applied → member). |
| **Membership Application** | ✅ | Membership is by application. Covers application form, household details, **exactly 1 sponsoring member** (who confirms the sponsorship in the app), supporting documents, **membership committee** review with votes and decision notes, status (submitted → sponsor confirmed → committee review → approved / declined / waitlisted), initiation fee (small or $0, configurable), and the welcome and onboarding sequence once approved. Approval turns the Lead into a Member and Household. |
| **Membership Cap & Waitlist** | ✅ | The club has a **cap**. Tracks **one club-wide cap counted per person** (not per tier or household), current count, and an ordered waitlist of approved applicants with position and date. Each open slot goes to the next person in line, who gets an offer and a deadline to accept. Applicants can see their position in the web app. |
| **Audience / Segment** | ✅ | Saved, rule-based lists, for example: "families with kids 5–8 not in learn-to-skate", "Season Pass holders who haven't renewed", "guests nominated 3+ times", "figure skaters aging up to the next level". Built from Person, Household, Registration, Attendance and House Account data. |
| **Campaign** | ✅ | A planned send or push to a segment through one or more channels (email, SMS, push, in-app, printed flyer with QR), with goal, schedule, content, promo code and results. |
| **Template / Content** | ✅ | Good-looking, mobile-friendly branded email, SMS and landing-page templates, so staff can send something polished without a designer (a direct fix for today's poor emails). Program and event "cards" are generated from the catalog, so marketing always shows current dates and prices. |
| **Club Hub (in-app feed)** | ✅ | **The web app is the club's social space.** A feed of announcements, game results and standings, upcoming events, program openings, photos, LiveBarn highlights and member milestones (with photo consent). **Members can post as well as staff.** Moderation is out of scope for now; we will revisit it later. The feed has a **club-wide, cross-group space** where everyone mixes, plus a **channel per Group** (Men's Hockey, Old-Timers, each mixed skate, figure levels, parents). A member's feed combines the club-wide space with every Group they belong to, so a person in three overlapping groups sees all three without joining each one by hand. Posts can be pinned. Each post can also go out as an email or text digest, so people who never open the app still see it. |
| **Post / Announcement** | ✅ | A single item in the Club Hub. Records author, audience, body and media, schedule, pinned state, and whether to also send it by email or text. Many posts are generated automatically (final scores, new program dates). A public share link lets members forward posts to friends, which brings in Leads. |
| **Automated Journey** | ✅ | Lifecycle triggers that run without staff:<br>• Renewal reminders before season starts.<br>• "Registration opens" alerts.<br>• Waitlist openings.<br>• Lapsed-member win-back.<br>• Guest → member nurture after a guest's 2nd or 3rd visit.<br>• Age-up and level-up suggestions (e.g. learn-to-skate → hockey or figure).<br>• Post-event follow-up.<br>• Birthday-party leads. |
| **Promotion / Offer** | ✅ | Promo codes, early-bird pricing, bring-a-friend, first-session-free, sibling discounts. Tracked to the Campaign that produced each sale. |
| **Referral** | ✅ | Member-to-friend referrals with tracking and optional rewards (House Account credit). For a nomination-based club this is likely the most effective growth channel. |
| **Event Marketing / Open House** | ✅ | Try-hockey and try-skating days, open houses, showcase games, figure skating exhibitions. Includes RSVP capture, which feeds Leads. |
| **Attendee / Spectator** | ✅ | People who come to games and shows (ticket holders, guests of players). Captured at ticket purchase or Wi-Fi/QR check-in, with consent, so they can be marketed to later. |
| **Attribution & Results** | ✅ | Which campaign, referral or event produced each registration, pass or membership. Feeds Reports: cost per new member, conversion rate by source, and campaign revenue. |

**Constraints:** all marketing must respect **Communication Preference / Opt-in** (section F). Marketing consent is separate from operational and emergency messages, so a family can opt out of promotions and still get closure alerts. Marketing to minors goes to their guardians only.

---

## Biggest gaps in the original list (priority order)

1. **Person / Household / Membership.** The list has staff but no members or families, and those are the main customers.
2. **Time Slot + Ice Contract.** The shared schedule that ice, rooms, programs and rentals all compete for, plus recurring contract ice, which is likely the largest revenue line.
3. **Waivers, Certifications, Incidents.** The legal and safety layer for minors on ice.
4. **Product Catalog, Account Balance, Passes and Credits.** One way to sell everything, and one balance per family.
5. **Season / Session.** The time container that almost everything else hangs off.
6. **Equipment, Maintenance, Compliance.** Operator-side facility operations. The capital equipment chain is Asset → Equipment Log → Preventive Maintenance Plan → Work Order → Service Provider → Service Record. When the refrigeration plant fails, there is no ice, and every other object on this page is affected.
7. **Teams, Rosters, Skill Levels, Waitlists.** Needed to make Programming actually work.

## Open questions for Wissahickon

- Roughly how long is the membership waitlist today?
- Mixed skates: how far ahead must a host volunteer before the skate is cancelled (e.g. 48 hours)? Since nobody owns a mixed skate, can any of its program heads change it?
- Season Pass: which sessions does it cover (pickup and stick & puck, leagues, or all hockey ice)? Is there a figure skating version? Can it be paid in installments?
- Which payment methods can members use to pay the monthly invoice (card, ACH, check, other)?
- Guests: is there a fee, a limit on visits per guest or per member, and is the sponsoring member responsible for the guest's charges?
- Do visiting hockey teams and officials also come in through guest nomination, or through a separate path for outside groups?
- Which governing bodies and insurance carriers must records sync with?
- Is there an existing accounting system, POS or payroll provider we must integrate with rather than replace?
- Which outside food vendors operate on site, and how is their revenue split?
