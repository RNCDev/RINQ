# Operations demo for Lisa and Jon: design

Date: 2026-12-22. Status: draft, awaiting builder check and approval.

## Intent

Wissahickon Skating Club (WSC) runs on a patchwork of tools:

- the **wissskating.com WordPress site**, built and themed by an outside designer
- **MyWSConnect** for registration and membership
- **TeamSnap** for teams
- a separate **point-of-sale (POS)** system, whose sales have to be moved into the books by hand
- the **PayWSC** form and an **online store** for everything else
- possibly **LiveBarn** for video

We want to move two staff members, **Lisa Abramowitz** (Registration & Membership) and **Jon Buehler** (General Manager), to one RINQ system. Those spellings come from the club's Contact page.

The case has two halves:

- **Operational:** easier for staff, and better for members.
- **Economic:** what all those tools cost.

This demo makes the **operational** case. The economic case comes later. For now the demo only reserves a place for it, with placeholder figures.

The core message is "**one system, one place to change things.**" Today Lisa and Jon keep the same facts (times, prices, dates) in WordPress pages, PDFs, flyer images, MyWSConnect, TeamSnap and the POS. Every change means editing each of those copies by hand, so the copies drift apart.

In RINQ, a fact is entered once and shows up everywhere it's needed. A Claude agent on top lets staff simply ask for a change in a sentence, then review and approve it.

## Audience and format

- **Readers:** Lisa and Jon. They will click through it alone, at their own pace, possibly more than once. They aren't technical. They know the club's routines far better than we do.
- **Format:** a clickable HTML story (approach A below). No video, no narration, no sign-in.

## Goals

- Lisa and Jon recognise their own weekly chores in the "Today" side, and see each one shrink in the "With RINQ" side.
- Show member-facing weaknesses of today's site, using real screenshots, and how RINQ fixes each.
- Show what a Claude agent adds on top of RINQ: staff ask in plain words, the agent prepares the change, and a person approves it.
- End on "everything in one system", with a placeholder slot for the cost comparison.

## Non-goals

- The economic argument. Only a placeholder panel, clearly marked "Coming next: the cost side", with blank figures.
- Building any real RINQ feature (a staff site editor, a Claude agent). Everything in the demo is a mockup.
- Connecting to the live demo (rinq-demo.fly.dev). This was approach C, and it was not chosen.

## Anti-goals (a failure even if it works)

- **Making Lisa, Jon or the club's designer look bad.** Frame every problem as a limit of the tools, never of the people. Say "the tools make you do this", not "you're doing it wrong". The typo and the "five vs ten" mismatch are shown as what happens when the same text lives in many places.
- **Overclaiming.** A staff reading it must not come away believing RINQ already edits the website or already has a Claude agent. A small, consistent marker on each mocked screen says whether it is **"In RINQ today"** or **"Planned"**.
- **Feeling like a sales deck.** Use plain words and real club details (real session times, real prices). No hype.

## Approaches considered

- **A. Standalone story page (chosen).** One self-contained set of HTML scenes. "Today" uses screenshots of wissskating.com. "With RINQ" and "RINQ + Claude" are animated mock screens.
  - Pros: fast to build, fully under our control, works offline and as a private link.
  - Cons: even features RINQ already has are shown as mockups.
- **B. Guided tour inside the live demo.** The most convincing option, but the strongest scene (website editing) isn't built yet. It would mean weeks of building features first.
- **C. A hybrid: the story page plus "Try it for real" links into the live demo.** More convincing than A, at the cost of extra build work and a dependency on the hosted demo staying healthy.

The user picked **A**.

## Evidence from wissskating.com (captured 2026-12-22)

Screenshots are in `docs/research/current-site/`, desktop at 1440 px and phone at 390 px.

| # | Finding | Screenshot |
|---|---|---|
| 1 | Schedules live in PDFs and flyer images. This includes the holiday schedule, the youth practice schedule and the pricing worksheet. They can't be searched or added to a calendar. Every change means a new file. | `09-holiday-public-skating.png`, `13-holiday-mobile.png`, `10-youth-practice-schedules.png`, `05-dues-fees.png` |
| 2 | Members learn MyWSConnect from three separate QuickStart PDFs: non-members, figure and lessons skaters, and hockey families. | `06-mywsconnect-start-here.png` |
| 3 | There are three places to pay: MyWSConnect for membership, PayWSC for parties, rentals and pro shop balances, and the online store for tickets and donations. Each carries a warning about what it is *not* for. | `08-paywsc.png`, `02-home-full.png` (footer) |
| 4 | Desktop and phone versions of the hero say different things: "fewer than **five** clubs" on desktop, "fewer than **ten**" on phone. | `01-home-top.png`, `11-home-mobile-top.png` |
| 5 | A "Pubic Skating" typo is on the member Schedules page. | `04-member-schedules.png` |
| 6 | Some menu addresses contain "draft-new-pgl-page". There are about 40 menu items in total. | (link list, not visible in screenshots) |
| 7 | The only social link is Facebook. | `02-home-full.png` footer |

The 2026–27 public sessions, prices and holiday dates are already captured as data in `lib/club.ts`. Use them for the "With RINQ" side so the numbers match.

## Structure

The demo has a cover, five scenes and a close. Each scene has three views, switched by a segmented control: **Today** · **With RINQ** · **RINQ + Claude**. "Next scene" moves on. A progress rail shows where you are.

**0. Cover: "One place to run the rink."**
Shows the current tools as separate tiles: WordPress, MyWSConnect, TeamSnap, POS, PayWSC and store, LiveBarn. They animate into one RINQ tile. One line says who it's for and that it takes about 5 minutes.

**1. Posting the holiday public skate (Lisa and Jon, website).**
- **Today:** an animated checklist of the steps, each ticking off with the tool's name.
  - Make the flyer image.
  - Export the schedule PDF.
  - Upload both to WordPress.
  - Edit the holiday page.
  - Update the homepage "What's Hot" card.
  - Check the phone layout separately.
  - Set it up in MyWSConnect if it's bookable.
  - Email members.
  - Post to Facebook.

  It ends on "the same dates, typed 6+ times", with screenshot evidence for findings 1, 4 and 5.
- **With RINQ:** one form (dates, times, price, capacity). On "Publish", the change fans out to public calendar, news post, ticket sales, member Home, and an email or text to members. The last two show mock phone screens.
- **RINQ + Claude:** Lisa types "Add daily public skating Dec 26–31, 12:30–2:30, $8, $4 rentals, and let members know." The agent shows a filled-in draft of the same form plus the announcement text. Lisa clicks "Approve". The same fan-out plays.

**2. A parent looking for this week's schedule (members).**
- **Today:** a click path from the homepage through menus to a PDF, plus the three QuickStart guides.
- **With RINQ:** a member's Home with their family's week, on a timeline, one sign-in.
- **RINQ + Claude:** the parent asks "When is Maya's next practice and is the rink open Dec 31?" and gets an answer that points to the timeline.

**3. Paying for things (members and front office).**
- **Today:** three payment places, each with its warning text.
- **With RINQ:** one house account, a monthly invoice, card or ACH.
- **RINQ + Claude:** Jon asks "Who's past 60 days?" and the agent drafts reminder messages for him to approve.

**4. The front desk and the books (Jon).** The POS today rings up the **pro shop and food**. Each month **Jon** re-enters those sales in QuickBooks.
- **Today:** a pro shop or food sale on the POS, then a month-end export, then Jon retyping it into QuickBooks, then reconciling it against the bank.
- **With RINQ:** RINQ's front desk already sells public-skate tickets. Its sales and the house accounts already flow into a monthly QuickBooks journal file with no retyping (**In RINQ today**). Pro shop and food sales at the same desk, charged to the member's account or paid on the spot, are **Planned**. The scene says this plainly: "Tickets work today. The pro shop and food come next, into the same file."
- **RINQ + Claude:** Jon asks, "Get November ready for QuickBooks." He gets the file plus a plain summary, approves it and sends it.

**5. The whole team at once (multi-player).** Today, changes pile up behind whoever holds the WordPress login or the TeamSnap admin role, often through email and text chains. In RINQ, each person's role decides what they can do (roles and permissions are **In RINQ today**). A shared **Claude Project, "WSC Operations"**, connected to RINQ, lets the whole staff work in parallel, each through their own chat (**Planned**).
- **The setup.** The Project holds the club's shared knowledge: policies, the annual calendar plan, prices, board decisions and how-tos. Everyone starts from the same context, and nobody has to re-explain the club.
- **A busy holiday week, as four parallel chat lanes:**
  - **Lisa** adds the holiday skates and opens registration for a new lesson series.
  - **Wally** (Director of Hockey) moves two practices. The change reaches families.
  - **Xavier** (Pro Shop) adds a new skate-guard item and price.
  - **Jon** sees one approval queue with the others' changes, plus a refund request. He approves them and closes the month.
- **Guardrails, made visible.** Claude acts only within the asking person's role. When Wally asks to change public-skate prices, Claude routes the change to Jon for approval rather than doing it. Every change shows who asked, what Claude did, and who approved it, in RINQ's audit log.
- **Members are players too (light touch).** A parent asks the club's member assistant a question and gets an answer from the same RINQ data. Anything it can't answer becomes a message to Lisa, with the context attached.
- **Today side:** the same week drawn as a single bottleneck. Four people's requests funnel by email to the one or two people who can edit each tool, and wait there.

**6. Close: "What changes for Lisa and Jon."**
- A side-by-side tally: steps and tools before vs after, per scene, and "people who can make the change" before vs after.
- "Everything in one system" restated.
- A greyed **"Coming next: the cost side"** panel. It lists TeamSnap, MyWSConnect, WordPress (hosting, theme, designer time), POS and LiveBarn, each with a `$ —` placeholder.

## Look and feel

Use the RINQ design system (`design/system/`), Timeline direction:

- white ground, hairlines, ink text, 8 px controls
- Space Grotesk headings, Inter text
- colour only for status

The "Today" side sits on a slightly sunken surface, with the real screenshots in thin browser-frame chrome. The "With RINQ" side is clean white. Motion answers clicks only: nothing auto-plays except the step animation after you choose a view. Respect reduced motion.

## Constraints

- Plain HTML, CSS and JS. No framework, no build step. It must open from a file and work as a published artifact. Keep it in one folder with relative paths.
- Use cropped copies of the screenshots, not the full-page captures, so the folder stays small.
- Desktop first (a laptop at about 1280–1440 px). It should still be readable on a phone, but needn't be polished there.
- It uses the club's name, logo and screenshots. Build it locally. Publishing a private link is the user's call.

## Decided

- Format: a clickable HTML story (A).
- Focus: the operational argument. The cost side is placeholders only.
- Pain points to show: hard-to-find information, WordPress upkeep, limited social media, the separate POS with accounting migration, and the core "one system for all operations".
- Names: Lisa Abramowitz and Jon Buehler.

## Calls I made (correct any)

- **Folder:** `design/operations-demo/` (`index.html`, `demo.css`, `demo.js`, `img/`).
- **Five scenes and the order above.** The website scene comes first because it's the focus. The multi-player scene comes last because it builds on the single-person Claude views before it.
- **The Claude views show Claude chat inside a shared Project connected to RINQ.** They are drawn as a generic chat panel labelled "Claude · Project: WSC Operations". They should not be a pixel copy of the Claude app.
- **Staff names in scene 5** (Wally Muehlbronner, Xavier Lofton) come from the club's public Contact page, like Lisa's and Jon's. Members stay invented.
- **The "Today" step lists are my best guess** at Lisa and Jon's routine, built from what the site shows. Mark them so they can be checked with Lisa and Jon. Wording: "Here's how we think it works today. Tell us what we got wrong."
- **"In RINQ today" vs "Planned" markers.** The builder check confirmed these against the repo.
  - **In RINQ today:**
    - public calendar and ticket sales
    - member Home and timeline
    - house account and monthly invoices, which record card, ACH, cash or check payments
    - balance aging and the half-season charging pause (Club › Billing)
    - front desk: ticket check-in, walk-ins and voids
    - in-app club feed and messages
    - teams: rosters, RSVP and attendance
    - QuickBooks journal export
  - **Planned:**
    - the staff website and news editor
    - sending email and text (vendors chosen, not built)
    - taking card and ACH payments online (Stripe chosen, not built)
    - posting to Facebook
    - front-desk sales charged to a house account beyond tickets, such as pro shop and food
    - every Claude agent view
  - Mark each item in a fan-out or list separately, rather than the whole screen, so a "Planned" item doesn't hide what already works.
- **Team beat (TeamSnap).** Scene 2 gets a short extra step. A coach moves Tuesday's practice and the change reaches every family's timeline. Families confirm (RSVP) in RINQ. Today this is a TeamSnap message plus a site PDF that someone has to re-upload. This makes "everything in one system" cover TeamSnap.
- **Invented people.** Families, children and past-due members are made-up names. Sessions, prices and dates stay real, from `lib/club.ts`. Nothing comes from `data/private`.
- **Social media:** shown inside scene 1's fan-out as "Post to the club feed, and optionally Facebook". Not its own scene.
- **LiveBarn:** a cover tile and a cost placeholder only. RINQ integrates with it rather than replacing it.

## Left to the builder

- The animation technique (CSS transitions vs small JS timelines).
- Exact crops of the screenshots.
- Copy polish, within the voice rules in `design/system/README.md`.
- How the progress rail looks.
