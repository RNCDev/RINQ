# Wissahickon Rink Model: 2. Generalizing for Other Rinks and Facilities

*Draft v0.1, 2026-12-11. This reviews the Wissahickon object model in [01-major-objects.md](01-major-objects.md) and proposes changes so the same model works for other rinks, and for facilities that aren't rinks.*

---

## 1. Review: what Wissahickon taught us

Wissahickon is an unusual customer, and that makes it a good first one. Most rink software assumes a **public rink selling ice by the hour**. Wissahickon is the opposite: a **capped, application-only members' club** on **one sheet**. It runs on house accounts instead of cash, members run the calendar and trade ice among themselves, and volunteers decide whether a mixed skate happens at all.

If the model handles Wissahickon *and* a 4-sheet commercial rink, it handles most of the market. The review below separates what is **Wissahickon policy** (should be configuration) from what is **universal structure** (should be the model).

| Wissahickon specific | Make it… | Generalized concept |
|---|---|---|
| Members' club, application, 1 sponsor, committee review | Configuration | **Access Model**: open / membership / application. Applications have configurable steps (sponsors required: 0–n; reviewers: committee, board, staff; fee: 0–n) |
| Cap of one number, counted per person | Configuration | **Capacity Policy** on any Offering: per person / per household / per tier |
| House account, monthly invoice, half-season limit, charging block | Configuration | **Account Policy**: prepaid, pay-at-purchase, or credit (house account) with billing cycle, aging limit and enforcement action |
| Guest nominated by a member for a day | Configuration | **Guest Policy**: open walk-up / member-nominated / not allowed; fees; visit caps |
| 2 seasons (Fall/Winter, Spring/Summer) | Configuration | **Season** list per facility |
| Program heads + board plan in Aug/Sep | Configuration | **Allocation Plan** with configurable planners and approvers. A commercial rink uses the same object with a GM as the only approver |
| Program heads trade ice; board mediates | Configuration | **Allocation Trade** with configurable approver and escalation path |
| Mixed skate runs only if 1 volunteer hosts | Configuration | **Session Activation Rule**: minimum hosts, minimum sign-ups, cutoff time |
| 1 sheet, July shutdown | Data | Just Resources and Closures. Nothing special |
| Hockey + figure only | Data | **Sport / Discipline** list per facility |
| LiveBarn | Integration | **Integration** slot for video. Other rinks may use other providers or none |

**Conclusion:** almost nothing at Wissahickon needs special code. It needs a **policy layer**: rules each facility sets, sitting on top of a shared structural model. That is the main change this doc proposes.

---

## 2. The multi-hat person: the hardest test

Take one real-life case, **Alex**, at Wissahickon:

- A **member** (counts 1 toward the cap)
- A part-time **front-desk employee**
- A **board member**
- **Figure skates** (freestyle sessions, holds a Season Pass for figure)
- Plays **Men's Hockey** and is on the **Old-Timers** team, so is eligible for several **mixed skates**
- **Parent** of a child on the **Mites** hockey team
- Sometimes **volunteers** to host a mixed skate

What the model must do for Alex:

| Need | How the model handles it |
|---|---|
| One identity | One **Person**, one login. Alex never has a "staff account" and a "member account." |
| Many hats | Each hat is a **Role Assignment**: *(person, role type, scope, start/end date)*. For example: Employee @ Front Desk; Board Member @ Club; Player @ Old-Timers; Guardian @ child. |
| Different permissions per hat | Permissions come from the role **and its scope**. Board powers apply only when acting as board; front-desk powers only at the counter. The app has a **"Acting as…" switcher** for staff and board tools. Member-facing screens just show everything Alex is part of. |
| One schedule | **"My Week"** merges every session Alex can attend (figure, Men's Hockey, Old-Timers, mixed skates), every shift Alex works, board meetings, and **the child's Mites practices and games**, color-coded by hat. Conflicts are flagged (e.g. a shift that overlaps the child's game). |
| One bill | Alex's household **House Account** collects Alex's food, pro shop and passes, plus the child's Mites fees, on one monthly invoice. **Employee pay is separate** (payroll, not the house account). If the club ever wants to net them off, that is a policy setting, off by default. |
| Employee and member pricing | Pricing rules check **all** of Alex's roles and apply the best eligible price (or the club's chosen order: employee discount vs. member price). They never stack unless a rule says so. |
| Conflicts of interest | When the board mediates an **Ice Trade** involving Old-Timers or Mites ice, or the membership committee reviews an application Alex sponsored, Alex is **flagged and recused automatically**. This is generated from Alex's roles, not tracked by hand. |
| Data access over a minor | As Guardian, Alex sees and manages the child's registrations, waivers, medical info and messages. As front-desk staff, Alex sees only what front desk sees about *other* children. The two powers never mix. |
| Compliance by role | Each role says what it requires. Front-desk employee needs an I-9 or employment file; volunteer hosting a skate with minors needs **SafeSport + background check**; board needs a signed conflict-of-interest form. One Person holds one set of **Certifications** that satisfy every role that needs them. |
| Not drowning in messages | Alex is in ~6 Groups. Messages are **deduplicated** (the same closure notice arrives once), and preferences can be set **per role and per Group** ("text me for Mites changes, email digest for Old-Timers"). |
| Life changes | Roles have end dates. When Alex leaves the board, board permissions stop automatically. When the child turns 18, they get **their own login** and the guardian link turns into a normal household link. When the child ages out of Mites, Group membership moves on through **Skill Level / age rules**. |

**Model change:** replace "Staff, in tiers", "Volunteer", "Official" and "Guardian" as separate kinds of record with **Person + Role Assignment (scoped, time-bound)**. Keep the tiers as **Role Types** with their own default permissions, pay rules and compliance requirements.

---

## 3. Proposed structural changes

### 3.1 Parties: people and organizations

| Change | Why |
|---|---|
| **Party = Person or Organization.** Both can hold accounts, sign contracts, be sponsors or vendors. | A youth hockey association renting ice, a sponsor and a food vendor are all organizations that buy from or sell to the rink. |
| **Role Assignment** (person, role type, scope, dates) replaces separate staff, volunteer and guardian records. | The multi-hat person (section 2). |
| **Household is many-to-many.** A person can belong to more than one household, each with a billing share. | Divorced and blended families: a child's fees split between two households is a top complaint about competitors. |
| **Group stays as is**, plus **Group types** (team, program, level, committee, parents-of, staff department, custom). Groups can be **rule-based** (auto-filled) or manual. | Overlapping groups were the key Wissahickon insight. Other rinks have the same pattern (adult leagues, synchro teams, high school co-ops). |
| **Relationships between Organizations.** A rink can host many associations, and an association can use many rinks. | The comparison research found that no competitor connects the rink operator with the clubs renting its ice. That shared system is RINQ's biggest opening. |

### 3.2 Facilities and resources

| Change | Why |
|---|---|
| **Hierarchy: Organization → Facility (site) → Building → Space → Sub-space.** | Multi-site operators (one company with 3 rinks), municipal rec departments, and campuses. |
| **Space has a Space Type with typed attributes.** An ice sheet is one Space Type (dimensions, splittable into halves or thirds, resurfacing buffer, ice-in/ice-out dates). Others include **pool lanes, turf fields, courts, curling sheets, studios, party rooms, locker rooms**. | The same scheduling, booking and maintenance logic then works for a fieldhouse or aquatic center. |
| **Splittable resources.** A sheet can be booked whole, as halves, or as cross-ice thirds; booking a part blocks the whole, and booking the whole blocks every part. | Multi-team practices, learn-to-skate stations, cross-ice Mites. Pools (lanes) and fields (halves) work the same way. |
| **Asset, Equipment Log, Preventive Maintenance, Work Order and Service Provider apply to any facility.** Ice-specific readings (brine temperature, ammonia) become **reading templates per asset type**. | A pool has chlorine and pH logs; a turf field has infill checks. The chain is the same, only the readings change. |
| **Closures attach at any level** (facility, building, space) and can repeat (Wissahickon's yearly July shutdown). | Outdoor rinks, seasonal pools, holiday closures. |

### 3.3 Time and allocation

| Change | Why |
|---|---|
| **Three layers of time:**<br>1. **Allocation Plan:** who gets which blocks this year (Wissahickon's Aug/Sep plan, or a commercial rink's contract season).<br>2. **Block / Allocation:** a recurring block owned by a program, association or contract holder.<br>3. **Session / Slot:** the actual dated occurrence people attend. | Every rink does yearly planning, but the competitors model only layer 3. Separating the layers lets a program head move one Tuesday without rewriting the plan. |
| **Allocation owners can be shared** (Wissahickon's mixed skates are jointly owned). | Shared ownership is common: co-op teams, shared figure freestyle ice. |
| **Allocation Trade** with a configurable approval and escalation path (at Wissahickon: peer accept, or board mediation; at a commercial rink: the scheduler approves; at a municipal rink: a permit office). | Same object, different approvers. |
| **Session Activation Rule:** a session is *tentative* until conditions are met (≥1 volunteer host, ≥N sign-ups, a goalie count), then *confirmed*, or *auto-cancelled* at a cutoff. | Wissahickon's mixed-skate rule. Also common elsewhere: drop-in hockey needs 2 goalies, a clinic needs 8 kids. |
| **Ice Contract** stays, as one kind of Allocation that has a price and an invoice schedule. | It is the main revenue line at commercial rinks. At Wissahickon it barely applies, but the structure is the same. |

### 3.4 Commerce: Entitlements and Accounts

The biggest simplification: **memberships, season passes, punch cards, registrations, tickets, guest nominations and ice contracts are all *Entitlements***. Each one is a right, held by a Party, to access something, for some period, at a price.

| Entitlement | Grants | Example |
|---|---|---|
| Membership | Club access, member pricing, eligibility to buy other entitlements | Wissahickon membership |
| Season Pass | Unlimited sessions matching a rule, within dates | Hockey Oct–Mar, ~$1,000 |
| Punch card / credits | N sessions | 10 public skates |
| Registration | A seat in a program | Mites, Fall/Winter |
| Ticket | Entry to one event, transferable | Showcase game |
| Guest Nomination | One day of access, held by the guest, paid by the sponsor | Wissahickon guest |
| Ice Contract | A recurring Allocation | Association's Tuesday ice |

**Check-in** then becomes one question everywhere: *does this person hold a valid entitlement for this session?* The answer is recorded against that entitlement, which gives usage data on flat-price passes for free.

**Accounts:**
- **Account** belongs to a Party (household or organization), and has an **Account Policy**: prepaid / pay-now / credit (house account).
- Credit-account settings: billing cycle, aging limit, enforcement action (warn, block charging, block access).
- Wissahickon = credit account, monthly cycle, half-season aging limit, block charging. A public rink = pay-now. A commercial rink = pay-now for families, credit for associations with contracts.
- **Charge authority:** which household members may charge to an account, and limits for minors.

### 3.5 Policy layer

All the Wissahickon-specific rules become **Policies**: settings each facility configures, versioned, with an effective date:

- **Access** (open / membership / application)
- **Capacity** (membership cap per person or per household; session caps)
- **Guest**
- **Pricing** (who gets what price; how discounts combine)
- **Account**
- **Eligibility** (Groups, age, level, entitlements)
- **Activation** (minimum hosts or sign-ups, cutoffs)
- **Allocation & Trades** (planners, approvers, escalation path)
- **Compliance by role** (what each Role Type must hold)
- **Communication** (consent defaults, quiet hours)

**Templates** bundle sensible defaults per operating model (section 4), so a new rink starts from a template rather than a blank page.

---

## 4. Operating-model templates

| Template | Access | Accounts | Time model | Key modules | Notes |
|---|---|---|---|---|---|
| **Members' club** (Wissahickon) | Application, cap, sponsors | House account (credit) | Member-planned allocation, trades, volunteer-activated sessions | Membership application, Club Hub, Groups, guest nomination | Small staff; volunteers do much of the work |
| **Public / commercial rink** (1–4 sheets) | Open | Pay-now; credit for contract holders | Contract ice + public sessions + in-house programs | Ice Contracts, drop-in sessions with capacity, POS, concessions, learn-to-skate, parties | Ice utilization and revenue per ice hour are the core metrics |
| **Municipal / parks & rec** | Open, resident vs. non-resident pricing | Pay-now | Permits, seasonal allocation by policy | Resident verification, permits, multi-facility, accessibility, public reporting | Many facility types (pools, fields, rinks) under one org |
| **Association / club without its own rink** | Registration | Pay-now, payment plans | Buys ice from one or more rinks | Registration, rosters, teams, governing-body sync, volunteers, tryouts | Connects to the rink side through Ice Contracts: the shared system between rink and associations |
| **School / college rink** | Affiliation (students, staff) + public | Pay-now / charge to student account | Varsity and club priority + public | Affiliation verification, team priority | |
| **Outdoor / seasonal rink** | Open | Pay-now | Season window, weather closures | Weather closures, capacity, rentals | Ice-in and ice-out dates matter more |
| **Multi-sport facility** (fieldhouse, aquatics, racquet) | Any | Any | Same 3 time layers | Space Types other than ice | Proves the model isn't ice-only |

---

## 5. Other changes from the review

1. **Rename "Season / Session / Term" → Season**, and use **Session** only for a dated occurrence on the schedule. "Session" was used for both, which caused confusion. *(Already done in 01.)*
2. **Make Leads people, not a separate table.** A Lead is a Person with no active membership plus a **lifecycle stage**. That way, a guest who becomes a member keeps their history.
3. **Certifications belong to the Person, requirements belong to the Role Type**, so one SafeSport certificate counts for coaching, volunteering and board service at once.
4. **Governing bodies are an integration, not built in.** USA Hockey, US Figure Skating, Hockey Canada, Learn to Skate USA, USA Curling: each provides membership number validation and roster rules through an adapter.
5. **Every rule-driven decision is explainable.** "Why can't I book this?" shows the reason: not in an eligible Group, account blocked by aging, session full, waiver missing. This is a direct fix for the confusing-admin-tool complaints in [the comparison research](../research/comparison.md).
6. **Audit log on all policy and permission changes**, especially for minors' data and money.
7. **Multi-tenancy from day one.** Organization is the tenant. A Person can be known to several tenants (a skater who plays at two rinks) with consent, keeping one login.
8. **Leaving a role is as important as gaining one:** ending a role removes permissions, Group membership and message subscriptions. This includes the case of a member whose membership ends but who still owes money.

---

## 6. Revised core (replaces the "five core objects" in 01)

1. **Party** (Person, Organization) + **Role Assignment** + **Group**: *who*
2. **Facility → Space (typed, splittable)** + **Asset**: *where and with what*
3. **Allocation Plan → Allocation → Session**: *when*
4. **Offering → Entitlement**: *what someone has the right to*
5. **Account → Charge → Invoice → Payment**: *money*
6. **Policy**, which configures all of the above per Organization: *the rules*

Everything in 01 maps onto these six. Wissahickon becomes **the members'-club template plus its own Policies**, with no special code.

---

## Open questions

- Should RINQ support **multi-site operators** in version 1, or design for it and ship single-site first?
- Do we let a Person carry **one login across unrelated rinks** (e.g. a figure skater who skates at Wissahickon and a public rink), or keep each tenant separate at first?
- For employees who are also members: should the club ever **net pay against the house account**? Default proposed: no.
- Which **second customer type** should we validate next (public commercial rink, or an association that rents ice)? It decides which template to harden after the members' club one.
