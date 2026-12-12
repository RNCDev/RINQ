# LeagueApps: Market Research Brief

*Prepared December 11, 2026. Scope: company, product, pricing, persona workflows, user sentiment, hockey and rink fit, and 2024–2026 changes. Written to inform a competing product aimed at ice hockey and rink-based organizations.*

> **How to read the sourcing.** Each claim carries an inline link. Most review sites (Capterra, G2, GetApp, Software Advice, Google Play) and the LeagueApps help center (support.leagueapps.com) returned HTTP 403 to automated fetching. Material from those pages therefore comes from **search-engine snippets**, not pages we opened, and is often marked *(via search snippet)*.
>
> **Pages we opened and read directly:**
> - the Accel-KKR release and the YSBR NCSI article;
> - leagueapps.com: Media Room, Product Updates, Pricing, and the Hockey, Clubs and Facilities pages;
> - the App Store listing, JustUseApp and Trustpilot.
>
> **Every other link is snippet-only**, whether or not it is marked. Treat those claims as lower confidence. Dates are given wherever the source has one. Dollar figures for hockey costs are **illustrative**, not sourced.

---

## Executive summary

- **Who they are.** LeagueApps is a New York youth-sports operating platform founded in 2010 by Brian Litvack (CEO) and Jeremy Goldberg, both co-founders ([YSBR](https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/)). It is now **private-equity backed**: Accel-KKR made a "significant equity investment" in **October 2024**, and Arctos Partners took a minority stake ([Accel-KKR](https://accel-kkr.com/leagueapps-secures-significant-equity-investment-from-accel-kkr-to-accelerate-innovation-in-youth-sports)). Since then it has been buying companies: **RecTimes** (facilities, May 2025), **Mod11** (soccer competitions, June 2025) and **NCSI** (background checks, July 2026) ([LeagueApps Media Room](https://leagueapps.com/media-room/); [Youth Sports Business Report](https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/)).
- **Scale.** Reported scale has grown from **3,000+ orgs and $2B processed (2021)** to **"10,000+ leagues and clubs" (July 2026, trade press)**. We found no recent hard numbers from the company itself.
- **Business model.** There is no subscription. LeagueApps takes an **undisclosed percentage of each online transaction** and charges a one-time setup fee plus paid add-ons ([LeagueApps Pricing](https://leagueapps.com/pricing/)). One G2 reviewer puts the cost at **about 5% of each transaction** *(via search snippet)*. It is unclear whether that includes Stripe's fee. Admins can pass a "processing fee" on to families.
- **Where it is strong.** It is a registration and payments engine for clubs: payment plans, autopay, credits, invoices and reporting. Reviewers consistently praise the support team, and the free, ad-free **LeagueApps Play** app is rated 4.7★ on iOS across about 4.8K ratings.
- **Where it is weak.** The admin console is complex, with a steep learning curve. Communications and chat are weak, and app notifications are unreliable. Android lags iOS. Support is uneven when something breaks mid-registration. Pricing is opaque and transaction-based. Our inference is that this becomes expensive in dollar terms for clubs with large fees, such as AAA hockey.
- **Hockey fit.** LeagueApps has a real **USA Hockey membership verification** integration and a general-purpose **Facilities** module, which the RecTimes acquisition expanded. We found **no evidence** of rink-native capabilities: ice-slot allocation across associations, half-ice or cross-ice splits, game sheets and stats, referee assignment, or USA Hockey coach-certification and SafeSport status checks. One low-authority roundup ranks it behind hockey-native tools ([Zipdo](https://zipdo.co/best/hockey-league-management-software/)).
- **Market timing.** In 2026, NBC sold SportsEngine to PlayMetrics, reportedly for about $150M ([YSBR](https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/)). *Hypothesis, not verified:* hockey associations on SportsEngine may now face a migration decision, and consolidation creates switching moments that a hockey-native entrant can use.

---

## 1. Company snapshot

### Ownership and funding

| Date | Event | Source |
|---|---|---|
| 2010 | Founded in NYC by Brian Litvack and Jeremy Goldberg | [Accel-KKR](https://accel-kkr.com/leagueapps-secures-significant-equity-investment-from-accel-kkr-to-accelerate-innovation-in-youth-sports) |
| Jul 2021 | $15M Series B led by Contour Venture Partners, bringing total funding to about $35M | [Business Wire](https://www.businesswire.com/news/home/20210720006252/en/LeagueApps-Announces-15M-in-Series-B-Funding-to-Power-Youth-Local-Sports-Experiences-for-All); [TechCrunch](https://techcrunch.com/2021/07/19/leagueapps-raises-15m-to-be-the-operating-system-for-youth-sports-organizations) |
| **Oct 11, 2024** | "Significant equity investment" from **Accel-KKR**, plus a minority stake from **Arctos Partners**. Existing investors Contour and Hamilton Lane funds continued. Athlete investors include Julie Foudy, Shane Battier and Swin Cash. Amount not disclosed. | [Accel-KKR](https://accel-kkr.com/leagueapps-secures-significant-equity-investment-from-accel-kkr-to-accelerate-innovation-in-youth-sports) |
| May 8, 2025 | Acquired **RecTimes** (facility scheduling), now sold as **LeagueApps Facilities** | [LeagueApps Media Room](https://leagueapps.com/media-room/); [Facilities FAQ](https://leagueapps.notion.site/LeagueApps-Facilities-FAQ-s-0b68f80fc56b4606a42eb7bebbbc55a6) |
| Jun 2025 | Acquired **Mod11**, a soccer competition platform used by MLS NEXT, USL and the Elite Academy League, and launched "LeagueApps Soccer Competitions" | [LeagueApps Product Updates](https://leagueapps.com/product-updates/); [YSBR](https://youthsportsbusinessreport.com/?p=11774) |
| Jul 8, 2026 | Acquired **NCSI** (background screening). NCSI was carved out of the SportsEngine sale. It serves more than 90% of NGBs and is the only screening provider named in USOPC policy. Terms not disclosed. | [YSBR](https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/) |

*Data conflict:* the LeagueApps Media Room page, as parsed, dates the Accel-KKR release January 7, 2024. Accel-KKR's own release, [Caplight](https://www.caplight.com/company/leagueapps) and [CB Insights](https://www.cbinsights.com/company/leagueapps/financials) all give October 11, 2024, so we use October. Total-funding figures disagree across aggregators: $24.2M, $35.5M and $43.5M ([CB Insights](https://www.cbinsights.com/company/leagueapps/financials), [ZoomInfo](https://www.zoominfo.com/financial/leagueapps/347528828), [Caplight](https://www.caplight.com/company/leagueapps)).

### Scale over time

None of these figures is audited, and the company stopped publishing exact numbers after about 2022.

- **2019:** $1B processed ([TechCrunch, 2021](https://techcrunch.com/2021/07/19/leagueapps-raises-15m-to-be-the-operating-system-for-youth-sports-organizations)).
- **Spring 2021:** $2B processed and "more than 3,000 sports organizations" ([TechCrunch](https://techcrunch.com/2021/07/19/leagueapps-raises-15m-to-be-the-operating-system-for-youth-sports-organizations)).
- **Oct 2024:** "thousands" of organizations across 8 team sports, "billions of dollars" processed, and "millions" of players, parents and coaches ([Accel-KKR](https://accel-kkr.com/leagueapps-secures-significant-equity-investment-from-accel-kkr-to-accelerate-innovation-in-youth-sports)).
- **Jul 2026:** "more than 10,000 leagues and clubs" ([YSBR](https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/)). This is trade press and may count sub-entities differently from the 2021 "organizations" figure.
- One podcast page claims "$5B processed." It is a single, unverified source, so treat it as unreliable.

### Product lines (as of late 2026)

Feature lists below come from [leagueapps.com/clubs](https://leagueapps.com/clubs) and [Product Updates](https://leagueapps.com/product-updates/).

- **Registration and payments.** Custom forms, waivers with e-signatures, payment plans, autopay, discount codes, credits, recurring billing (2026), an e-commerce storefront, and add-ons for registration insurance and accident insurance (via Vertical Insure).
- **Club operations.** Tryouts, including multi-round tryouts (2026). **Team Builder** for clubs and for recreation (2026). Player evaluations and "Player Reports" (2026).
- **Scheduling.** A drag-and-drop club scheduler (2024), an **AI-powered club schedule importer** (2024), a global calendar (2026), and program-level schedules (2026). There are also next-gen **tournaments** with brackets, seeding and conditional team pricing, and **leagues** with schedule generation and standings.
- **LeagueApps Facilities.** Facilities features appear in 2024 product updates, before the May 2025 RecTimes deal, which LeagueApps says "expands" the module. The earlier relationship with RecTimes is unknown. Features include bookings across owned and rented space, rentals, contracts, mass invoicing, aging reports, and sync of booked practices into program schedules ([Facilities page](https://leagueapps.com/youth-sports-management-platform/facilities)).
- **LeagueApps Play (mobile).** Free and ad-free on iOS and Android, covering schedules, RSVP, chat, coach notes, brackets and invoices. An admin mode arrived on iOS (2024) and Android 5.0 (2025). The app also offers SafeSport-compliant U18 athlete access ([App Store](https://apps.apple.com/us/app/leagueapps-play/id1534160239); [Product Updates](https://leagueapps.com/product-updates/)). A **branded team app** is a paid annual add-on ([Pricing](https://leagueapps.com/pricing/)).
- **Websites.** The **Design Shop** offers WordPress-based sites that a designer builds as a done-for-you service rather than as DIY templates ([Design Shop](https://join.leagueapps.com/designshop); [clubs page](https://leagueapps.com/clubs)).
- **Safety and compliance.** An Ankored partnership (Jan 2025), with compliance status shown on rosters (2026). NCSI background screening came with the 2026 acquisition. NGB membership verification includes USA Hockey.
- **Reporting.** Smart tables, scheduled Excel exports, reports on abandoned registrations, retention, program comparison and cash-accounting journals, plus a member heat map.
- **Community and impact.** **NextUp** is described as "the largest youth sports leadership community" ([hockey page](https://leagueapps.com/sport/hockey/)). **FundPlay** awarded software and cash grants to 501(c)(3)s, funded by a pledge of 1% of revenue. It became the separate **FundPlay Foundation** in 2023, with LeagueApps covering 100% of its operating costs. It reported 60 software grants in 2022 ([FundPlay grant page](https://join.leagueapps.com/fundplay-software-grant); [2022 Impact Report](https://join.leagueapps.com/hubfs/LeagueApps-ImpactReport-2022.pdf)). *Gap:* we found no confirmation of FundPlay's 2026 status or terms.

---

## 2. Pricing model and fees

- **Model.** Usage-based with no subscription. LeagueApps takes a "small percentage" of each **online** transaction, deducted automatically. **Offline payments carry no fee.** There is a **one-time setup fee** and **optional annual add-ons**, such as a branded team app or custom website design. There are **no contract lock-ins**, payments are processed through **Stripe**, and nonprofits and large organizations get discounts ([LeagueApps Pricing](https://leagueapps.com/pricing/)).
- **No published rate.** The pricing page gives no percentage, setup amount or tier names. Quotes depend on organization size, type and add-ons ([Pricing](https://leagueapps.com/pricing/)).
- **Third-party data points:**
  - One G2 reviewer: "they earn their money per transaction… about 5% of each transaction" ([G2](https://www.g2.com/products/leagueapps), *via search snippet*). It is unclear whether that figure includes Stripe's cost, which LeagueApps' own blog cites as 2.9% + $0.30 ([LeagueApps blog](https://leagueapps.com/blog/merchant-account-payment-gateways/)).
  - Software Advice lists a starting price of "$495 one time," which is probably the setup fee ([Software Advice](https://www.softwareadvice.com/sports-league-management/leagueapps-profile/), *via search snippet*).
- **Refunds.** LeagueApps returns the full refunded amount to the cardholder **and also returns the transaction fee** to the organization ([Pricing](https://leagueapps.com/pricing/)). Credits are positioned as the way to keep revenue instead of refunding it ([Product Updates 2025](https://leagueapps.com/product-updates/)).
- **Who pays.** The pricing page frames the fee as paid by the organization. However, the help center documents an **optional "Processing Fee" that admins can add to each registration type**, as a percentage or a flat amount. The fee is waived when a discount code or credit covers the whole registration ([Program Pricing Options](https://support.leagueapps.com/hc/en-us/articles/360039865613-Program-Pricing-Options-and-Configurations), *via search snippet*). A 2012 LeagueApps blog post suggested $1–$5 per registration, a renameable label ("convenience fee"), and "very limited push back" ([LeagueApps blog, 2012](https://leagueapps.com/?p=1362), *dated*). **Organizations therefore can pass the cost on to families.** We did not find data on how often they do.
- **Other pricing levers in the product.** Early-bird and late pricing per program. Payment plans with labeled installments (2026). Conditional team pricing in tournaments (2025). Recurring billing (2026). Optional registration insurance and accident insurance, sold to families as add-ons, which are an extra revenue line for LeagueApps ([Product Updates](https://leagueapps.com/product-updates/)).

**Implication.** The transaction percentage is opaque and scales with the fee. For high-ticket programs such as AAA hockey (the tuition level is assumed, not sourced), a percentage-based platform fee is large in dollar terms. That makes a flat or capped fee a sharp wedge for a competitor (see section 8).

---

## 3. Core workflows by persona

> The help center blocked direct retrieval. The steps below come from help-article snippets, the marketing pages we opened, and organization-published parent guides, and each step is labeled with its source. Exact menu names may vary.

### 3a. Org admin / director (Admin Console)

1. **Create a program.** Program types include leagues, clubs, camps, tournaments (next-gen) and, since 2026, tryouts. Admins set capacity limits and waitlists, and add custom form fields, waivers (with e-signature since 2025) and document uploads ([hockey page](https://leagueapps.com/sport/hockey/); [clubs page](https://leagueapps.com/clubs); [Product Updates](https://leagueapps.com/product-updates/)). Tournament programs have sub-programs, team capacity, per-team min/max roster sizes, individual fees for players and staff joining a team, and optional registration for multiple teams ([help article](https://support.leagueapps.com/hc/en-us/articles/20798190416023), *via search snippet*).
2. **Set pricing.** Per registration type (player, free agent, team), admins configure early-bird and late rates, optional processing fees and discount codes ([Program Pricing Options](https://support.leagueapps.com/hc/en-us/articles/360039865613-Program-Pricing-Options-and-Configurations), *via search snippet*).
3. **Payment plans.** Admins enable them in the program's *Registration Options*, then build any number of plans on the *Payment Plans* page. Plans apply **only to registrations made after the plan exists**, which is a known pitfall ([How to create payment plans](https://support.leagueapps.com/hc/en-us/articles/360039863373), *via search snippet*). Installments can carry labels such as "deposit" or "uniform fee" (2026), and autopay uses stored cards ([Product Updates](https://leagueapps.com/product-updates/); [clubs page](https://leagueapps.com/clubs)).
4. **Membership verification.** Admins turn it on under *Integrations → Membership Verification*. See section 6 for USA Hockey.
5. **Financial aid.** **We found no documented scholarship or financial-aid application workflow.** Marketing points only to discount codes, credits and payment plans ([clubs page](https://leagueapps.com/clubs)). FundPlay is an outside grant program, not an in-product aid tool. *(Gap: this may exist in help docs we could not retrieve.)*
6. **Tryouts, then rostering.** The 2026 Tryouts module offers mobile check-in, scorecards, real-time results and up to three evaluation rounds. Admins then finalize rosters. **Team Builder** creates rosters across sub-programs from tryout pools or prior seasons, with draft rosters, player invitations and age grouping by cutoff date. A separate recreation version balances teams automatically ([Product Updates](https://leagueapps.com/product-updates/)). The clubs page also markets "tryout-to-team player invites" ([clubs page](https://leagueapps.com/clubs)).
7. **Scheduling.** The club scheduler (2024) auto-fills teams, athletes and staff from registrations. The AI importer brings in schedules from external files. Facilities bookings sync into club schedules, and bulk cancel and delete are available. Leagues get auto-generated schedules, standings and scores, and tournaments get brackets with seeding ([Product Updates](https://leagueapps.com/product-updates/)).
8. **Communications.** Message Center emails with drag-and-drop branding and paste-from-Google-Docs (2026), announcements pushed to the app, texts and alerts, and targeted messages to segments ([Product Updates](https://leagueapps.com/product-updates/); [clubs page](https://leagueapps.com/clubs)).
9. **Finance and reporting.** Invoices, credits, cash-accounting journal exports, aging reports (Facilities), abandoned-registration and retention reports, program comparisons, lifetime-value dashboards and scheduled Excel exports ([Product Updates](https://leagueapps.com/product-updates/)).
10. **Website.** The Design Shop builds the site as a done-for-you service, with a launch call to review the build and training as needed. Registration is embedded in the site ([Design Shop](https://join.leagueapps.com/designshop); [Build Process PDF](https://designacademy.leagueapps.com/wp-content/uploads/2025/11/LeagueApps-Design-Shop-Web-Site-Build-Process.pdf)).
11. **Mobile admin mode.** On iOS (2024) and Android 5.0 (2025), admins can see all teams, message, moderate chats and check players in ([Product Updates](https://leagueapps.com/product-updates/)).

### 3b. Coach (LeagueApps Play)

The coach view in the app shows the roster and contacts. Coaches can:

- send announcements by email and push notification;
- create and edit games and events;
- take attendance and check players in;
- enter scores;
- send "coach notes" to individuals or groups, with an urgent flag (2024);
- run team chat, with replies, reactions and photos (2025–26);
- evaluate players and run tryouts from the phone, with Player Reports delivered to families (2026).

Sources: [App Store listing](https://apps.apple.com/us/app/leagueapps-play/id1534160239); [Product Updates](https://leagueapps.com/product-updates/).

### 3c. Parent / player

1. **Create the parent account first,** as the "account supervisor," then add each child one at a time ([How to register your children](https://support.leagueapps.com/hc/en-us/articles/360039862953-How-to-register-your-children-for-a-program), *via search snippet*).
2. **Pick the program** and fill out the form, waivers and membership verification. Choose a payment plan if the organization offers one ([How to register for a payment plan](https://support.leagueapps.com/hc/en-us/articles/360039863053-How-to-register-for-a-payment-plan), *via search snippet*). Optional registration or accident insurance may be offered at checkout ([Product Updates](https://leagueapps.com/product-updates/)).
3. **Review the invoice summary,** then pay by card or by linked bank account, depending on the organization. The confirmation page offers to pay the balance, add another registration, or add a second parent to the family account (*via search snippet*, same article).
4. **Manage the household afterwards** in the member portal under "My Family Account," with a separate invoices page. The portal was redesigned in 2025 to work on mobile ([LeagueApps Parent Guide (org-published)](https://cdn.shopify.com/s/files/1/0589/5454/7407/files/LeagueApps_Parent_Guide.pdf); [Product Updates](https://leagueapps.com/product-updates/)).
   - *Known friction:* if a spouse registered the child, the other parent must be added to the Family Account by that spouse before the child appears under their login ([org FAQ](https://mobasketball.leagueapps.com/pages/faq), *via search snippet*).
5. **Use LeagueApps Play** for schedules across all children, RSVPs, chat, announcements, brackets, standings and invoice payments. Face ID and Touch ID login arrived in 2026 ([App Store](https://apps.apple.com/us/app/leagueapps-play/id1534160239); [Product Updates](https://leagueapps.com/product-updates/)).

---

## 4. What users love

| Theme | Evidence |
|---|---|
| **Support (strongest theme)** | Trustpilot is 4.8/5 on 139 reviews (87% 5★). Note that LeagueApps hasn't invited reviews recently, per Trustpilot. Reviewers write: "The support team at LeagueApps is by far the best I have ever worked with" (Mar 2026), "very repsosive [sic] and thorough" (Oct 2026), and "went above and beyone [sic] to help with invoicing questions" (Feb 2026) ([Trustpilot](https://www.trustpilot.com/review/leagueapps.com)). Hockey customers cite having a dedicated account rep before big registration launches, from the New Jersey Colonials ([hockey page](https://leagueapps.com/sport/hockey/)). |
| **Registration and payments** | "player registrations are simple and straight forward" ([Capterra](https://www.capterra.com/p/127065/LeagueApps/reviews/), *via search snippet*). Total Package Hockey reports launching new programs "in under five minutes" ([hockey page](https://leagueapps.com/sport/hockey/), vendor case study). Even a hostile App Store reviewer concedes "the financial aspect might be absolutely amazing" (Nov 2025, [App Store](https://apps.apple.com/us/app/leagueapps-play/id1534160239)). |
| **All-in-one breadth** | A 700+ member club said the tool "streamlined the operation of our club" ([Software Advice](https://www.softwareadvice.com/club-management/leagueapps-profile/reviews/), *via search snippet*). Facilities customer: "so much more than a scheduling tool" ([Facilities page](https://leagueapps.com/youth-sports-management-platform/facilities)). |
| **Parent app basics** | "Has all the information and is easy to use" and "keeps my son on schedule for practice and tournaments" ([JustUseApp aggregation of App Store reviews](https://justuseapp.com/en/app/1534160239/leagueapps-play/reviews), undated). iOS rating is 4.7★ across about 4.8K ratings ([App Store](https://apps.apple.com/us/app/leagueapps-play/id1534160239), Dec 2026). |
| **Aggregate scores** | Capterra 4.2/5 (61 reviews; ease of use 4.3, support 4.6). G2 4.8/5 (21 reviews) ([Capterra](https://www.capterra.com/p/127065/LeagueApps/), [G2](https://www.g2.com/products/leagueapps), *via search snippet*). The samples are small, and some Capterra and Software Advice reviews are flagged as vendor-referred. |

---

## 5. What users hate

| Theme | Representative evidence |
|---|---|
| **Communications and chat in the app** | "the communication side is horrid… Google calendar is better than their calendar" (App Store, Nov 1, 2025, [App Store](https://apps.apple.com/us/app/leagueapps-play/id1534160239)). "there is no way to receive a prompt or notification… when there's a post to the group chat" and "Notifications don't work in the latest release" ([JustUseApp](https://justuseapp.com/en/app/1534160239/leagueapps-play/reviews), undated). G2 reviewers repeatedly ask for better messaging and email formatting ([G2](https://www.g2.com/products/leagueapps), *via search snippet*). The 2025–26 chat overhaul (photos, replies, reactions) and Message Center are LeagueApps' answer. **We found no user reaction yet** to show whether they fixed the problem. |
| **App account and household model** | "I hate that I can't add my player's family members myself" (Sep 2023, [App Store](https://apps.apple.com/us/app/leagueapps-play/id1534160239)). "U can't create an account!!!" and "I'm part of 2 teams and only 1 shows" ([JustUseApp](https://justuseapp.com/en/app/1534160239/leagueapps-play/reviews), undated). Admins also find adding a participant manually slow because the parent must first be set up as account supervisor ([G2](https://www.g2.com/products/leagueapps), *via search snippet*). |
| **Android lags iOS** | "works for Apple… but some folks choose Android" ([Capterra](https://www.capterra.com/p/127065/LeagueApps/), *via search snippet*). The Android Home tab only reached parity in Q2 2026 ([Product Updates](https://leagueapps.com/product-updates/)). Google Play ratings conflict across aggregators: 4.5 on 481 reviews ([AppWisp](https://appwisp.com/app/android/com.leagueapps.mobile.client)) versus 3.8 on 1,104 reviews ([Grand Screen](https://grand-screen.com/apps/leagueapps-play/), Jun 2025). We could not verify the official Play Store figure. |
| **Admin complexity and learning curve** | "a flexible and complex platform with lots of functionality that can get confusing" ([Capterra](https://www.capterra.com/p/127065/LeagueApps/reviews/), *via search snippet*). "a lot of features, so there is a lot to learn" (Aug 2026) and "sometimes it is above my capabilities" (Nov 2026) ([Trustpilot](https://www.trustpilot.com/review/leagueapps.com)). "Event names are so long" for promotion ([G2](https://www.g2.com/products/leagueapps), *via search snippet*). |
| **Invoicing, refunds and registration building** | One harsh review, syndicated across sites: "customer service was terrible, not a user friendly software, invoicing was a nightmare, registrations were so difficult to build". Another: "payment systems are difficult to work with," citing limited refund and billing-adjustment options ([Capterra](https://www.capterra.com/p/127065/LeagueApps/reviews/) / [Software Advice](https://www.softwareadvice.com/club-management/leagueapps-profile/reviews/), *via search snippet*; these appear to be older reviews, around 2023). |
| **Uneven support under pressure** | "replies frequently email back 2–3 days later" ([Capterra](https://www.capterra.com/p/127065/LeagueApps/reviews/), *via search snippet*). "even an hour delay is too long" when something breaks mid-change (Mar 2026, [Trustpilot](https://www.trustpilot.com/review/leagueapps.com)). |
| **Cost** | Fees of about 5% per transaction were called the main downside ([G2](https://www.g2.com/products/leagueapps), *via search snippet*). Marketing emails continued after an opt-out request ([Software Advice](https://www.softwareadvice.com/club-management/leagueapps-profile/reviews/), *via search snippet*). |
| **Missing team-app basics (older reviews)** | No attendance tally, no uniform section, no map links, no photo sharing ([JustUseApp](https://justuseapp.com/en/app/1534160239/leagueapps-play/reviews), undated). Chat photo sharing was **added in 2025**, so that complaint is stale. RSVP reminders, bulk RSVPs and RSVP notes arrived in 2024, but we could not confirm an attendance tally ([Product Updates](https://leagueapps.com/product-updates/)). |

**Gaps in the sentiment research.** Reddit blocks our crawler, so **no Reddit sentiment was collected**. Parent-side complaints about pass-through processing fees **were not found** in any accessible source. That does not mean they don't exist. It mainly reflects that parents rarely review the vendor directly.

---

## 6. Hockey and rink-specific features and gaps

**What exists:**
- **USA Hockey membership verification.** Admins turn it on under *Integrations → Membership Verification*. Registration is **blocked until a valid membership is confirmed**. It applies to **players and staff**. The registrant's date of birth and last name must match the USA Hockey record. A number verified once pre-fills in later registrations. Copying or moving a player to another team re-checks verification and blocks the move if the number is unverified ([USA Hockey Member Verifications](https://support.leagueapps.com/hc/en-us/articles/1500004565681-USA-Hockey-Member-Verifications), *via search snippet*; [hockey page](https://leagueapps.com/sport/hockey/)). TeamSnap offers an equivalent feature ([TeamSnap help](https://helpme.teamsnap.com/article/1415-registration-set-up-usa-hockey)), so this is **table stakes, not a differentiator**.
- **Rink booking through Facilities (expanded by RecTimes).** The hockey page promises managing bookings "across rinks," tracking invoices and syncing booked practices to schedules ([hockey page](https://leagueapps.com/sport/hockey/)). The Facilities module supports split bookings, padding between bookings, multiple teams in one slot, recurring and overlapping bookings, rentals with flexible pricing, external booking requests, contracts, mass invoicing, aging reports and GL codes. It is available in Spanish and French ([Facilities page](https://leagueapps.com/youth-sports-management-platform/facilities); [Product Updates](https://leagueapps.com/product-updates/)). The module is **sport-agnostic**: the Facilities page never mentions ice.
- **Program types:** clubs, camps, tournaments and leagues, plus 2026 tryouts and Team Builder ([hockey page](https://leagueapps.com/sport/hockey/); [Product Updates](https://leagueapps.com/product-updates/)).
- **Safety and compliance:** Ankored compliance status on rosters, and NCSI background screening after the 2026 acquisition ([Product Updates](https://leagueapps.com/product-updates/); [YSBR](https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/)).

**No evidence found** of the items below. They may exist without public documentation, so verify them in a demo.
- Allocating an association's **ice contract** across teams by level and priority, or fairness rules for ice distribution.
- **Half-ice and cross-ice** slot splitting (ADM), and resurfacing (Zamboni) windows as schedule constraints. The generic "padding" option may approximate the latter.
- Rink-operator modules: **public skate and stick-and-puck sessions**, learn-to-skate classes sold by the slot, freestyle sessions, **pro shop / POS**, and locker-room assignment.
- **Game sheets, stats, penalties and suspension tracking.** Also **referee assignment and pay**, and integration with hockey sanctioning such as USA Hockey travel permits and tournament sanctions.
- Verification of **USA Hockey coach certification levels, SafeSport training status and CEP modules.** Only membership-number verification is documented.
- Hockey-specific roster rules: **birth-year and AAA/AA/A tiering, and affiliated or "AP" players.**
- **Canadian hockey** (Hockey Canada / HCR) integration. Facilities supports French, but we found nothing on HCR.

**Competitive position in hockey.** A 2026 roundup ranks LeagueApps **#6** for hockey league management, behind Pointstreak, RinkNet, HomeTeamsONLINE and TeamLinkt, which are more hockey-specific for stats and scheduling ([Zipdo](https://zipdo.co/best/hockey-league-management-software/)). That is a single low-authority listicle, so treat it as directional only. Anecdotally, other hockey clubs run on SportsEngine, as with Edge AAA ([SportsEngine](https://www.sportsengine.com/org/edge-aaa-hockey)), or Crossbar, as with the Madison Capitols ([Crossbar](https://madisoncapitols.com.app.crossbar.org/program/aaa-winter-season/10099)). We have no market-share data. One AAA club, the Madison Capitols, describes **3–6 ice days a week**, with at least two full-ice team practices weekly ([Madison Capitols](https://madisoncapitols.com.app.crossbar.org/program/aaa-winter-season/10099), *via search snippet*). *Inference:* ice scheduling is a dominant operational load for competitive hockey, and LeagueApps addresses it only generically.

---

## 7. Recent changes, 2024–2026, and user reactions

| Period | Change | Reaction found |
|---|---|---|
| 2024 | New drag-and-drop **club scheduler** and **AI schedule importer**. Admin mode on iOS. U18 athlete access (SafeSport-compliant). Android 4.1 rebuild. Smart tables, retention, abandoned-registration and cash-accounting reports ([Product Updates](https://leagueapps.com/product-updates/)) | None found |
| Oct 2024 | Accel-KKR / Arctos investment ([Accel-KKR](https://accel-kkr.com/leagueapps-secures-significant-equity-investment-from-accel-kkr-to-accelerate-innovation-in-youth-sports)) | None found. PE ownership typically raises the risk of price increases and upsells, but that is our inference. |
| 2025 | Ankored partnership (Jan). Registration insurance and e-signatures (Apr). **RecTimes** (May) and **Mod11** (Jun) acquisitions. Android 5.0 admin mode. Member-portal redesign. Chat photo sharing. Storefront updates ([Media Room](https://leagueapps.com/media-room/); [Product Updates](https://leagueapps.com/product-updates/)) | App Store reviewers still panned communications in Nov 2025 ([App Store](https://apps.apple.com/us/app/leagueapps-play/id1534160239)) |
| 2026 Q1–Q3 | Global calendar. Team Builder for recreation and clubs. Player Reports. Tryouts and multi-round tryouts. Accident insurance. Biometric login. Android Home tab. **Recurring billing**. Message Center. Expiring announcements. Separately, iOS v6.5 (undated) reworked team chat to work like group-chat apps ([Product Updates](https://leagueapps.com/product-updates/); [App Store](https://apps.apple.com/us/app/leagueapps-play/id1534160239)) | Trustpilot reviews in 2026 stay positive about support but mention the learning curve ([Trustpilot](https://www.trustpilot.com/review/leagueapps.com)) |
| Jul 2026 | **NCSI** acquisition. Observers question whether NCSI will keep serving rival platforms evenly ([YSBR](https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/)) | Industry concern about neutrality |
| Aug 2026 | Red Bull New York named LeagueApps its youth registration partner ([Yespress](https://yespress.io/leagueapps), secondary and unverified) | — |
| 2026 market | SportsEngine was sold by NBC/Versant to **PlayMetrics** for about $150M, against an ask reported at $400–500M ([YSBR](https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/); [TV Tech](https://www.tvtechnology.com/production/sports-production/playmetrics-acquires-sportsengine-from-versant)) | — |

**Direction of travel.** LeagueApps is moving up-market to **competitive clubs**: tryouts, Team Builder, evaluations and recurring billing. It is also adding **insurance and compliance revenue layers**, and rolling up adjacent tools through acquisitions. The 2026 roadmap is still mostly "club-generic" rather than sport-specific.

---

## 8. Implications and opportunities for a hockey and rink-focused competitor

1. **Win on transparent, family-friendly pricing.** LeagueApps' percentage model is opaque: about 5% per one reviewer, and it is unknown whether that includes card processing. Organizations can pass the fee on to families as a "processing fee." For high-ticket hockey (AAA tuition plus ice fees), a **flat per-registration fee or a capped percentage**, published on the website, is a clear sales line, framed as an illustrative "your AAA season costs families $X less."
2. **Own ice as the core object, not a generic "facility."** Build around the **ice contract**:
   - allocate weekly ice hours by team, level and priority, with fairness reporting;
   - split slots into half-ice and cross-ice for ADM;
   - treat resurfacing windows as schedule constraints;
   - trade ice between teams and associations;
   - bill ice costs back by team.
   We found no evidence that LeagueApps or RecTimes does this natively.
3. **Serve both sides of the rink.** Rinks need public skate, stick-and-puck, learn-to-skate, freestyle sessions, rentals and POS. Associations need registration and teams. LeagueApps markets Facilities as a separate module that syncs with program schedules, and it expanded the module through an acquisition. A single, natively **two-sided rink plus association model**, where the rink rents ice to the association in the same system, is a differentiated wedge.
4. **Deep USA Hockey compliance, not just member-number checks.** Verify the **coach CEP level, age-specific modules, SafeSport status and screening** in one compliance dashboard per roster, and support travel permits and tournament sanctions. LeagueApps' NCSI ownership may make rival platforms wary. Consider a neutral screening partner and include **Hockey Canada (HCR)** for cross-border reach.
5. **Hockey-native game day:** digital game sheets, stats, penalty minutes, suspension tracking, and referee assignment and pay. *Hypothesis, not verified:* gaps like these would push associations to run a second hockey-specific tool, such as Pointstreak, RinkNet or HockeyShift.
6. **Communications that work on day one.** LeagueApps' most persistent app complaint is unreliable notifications and weak chat, especially on Android. Ship **reliable push, unread tallies, RSVP counts and calendar-grade schedules**, with Android and iOS at parity from launch.
7. **Household-first accounts.** Let any guardian add family members or co-parents. Support multiple teams per child (such as an AAA team plus a school team) without one hiding the other. One-tap sign-up inside the app.
8. **Admin simplicity as positioning.** The learning curve is a recurring LeagueApps theme. Offer opinionated hockey templates, such as "Squirt A tryouts → teams → ice plan," that launch in minutes. Add migration tooling aimed at **SportsEngine customers who may be reconsidering after the PlayMetrics sale** (a hypothesis) and LeagueApps customers frustrated with costs.
9. **Financial aid built in.** We found no documented scholarship or aid-application workflow in LeagueApps. Equipment and ice costs make hockey unusually expensive, so a built-in **aid application, sliding-scale pricing and sponsor-funded scholarships** would land well with associations and their boards.
10. **Match the support bar.** Support is LeagueApps' most-praised attribute. Any competitor needs fast, human, in-season support (live chat and a named rep for large clubs), or it will lose on references.

---

## 9. Open gaps and items to verify

- The exact transaction rate and setup fee. Request a LeagueApps quote, or ask current customers for their rate.
- Whether LeagueApps has any native ice-slot, half-ice or rink-POS capability (ask in a demo of Facilities and Club Scheduler).
- The official Google Play rating and recent Android reviews (the Play Store page was not retrievable).
- Full Capterra and G2 review text, and Reddit sentiment (blocked to automated access).
- How many hockey organizations use LeagueApps today (no figure found).
- FundPlay Foundation's 2026 grant status.
- Whether NCSI pricing or access for non-LeagueApps platforms changed after July 2026.

---

## Sources

**Company and press**
- Accel-KKR press release (Oct 11, 2024): https://accel-kkr.com/leagueapps-secures-significant-equity-investment-from-accel-kkr-to-accelerate-innovation-in-youth-sports
- LeagueApps Media Room: https://leagueapps.com/media-room/
- LeagueApps Product Updates (2024–2026): https://leagueapps.com/product-updates/
- Youth Sports Business Report, NCSI acquisition (Jul 2026): https://youthsportsbusinessreport.com/leagueapps-acquires-ncsi-the-youth-sports-safety-provider-left-out-of-the-sportsengine-sale/
- Youth Sports Business Report, Mod11 coverage (Jun 2025): https://youthsportsbusinessreport.com/?p=11774
- TV Tech, PlayMetrics acquires SportsEngine: https://www.tvtechnology.com/production/sports-production/playmetrics-acquires-sportsengine-from-versant
- TechCrunch, Series B (Jul 2021): https://techcrunch.com/2021/07/19/leagueapps-raises-15m-to-be-the-operating-system-for-youth-sports-organizations
- Business Wire, Series B: https://www.businesswire.com/news/home/20210720006252/en/LeagueApps-Announces-15M-in-Series-B-Funding-to-Power-Youth-Local-Sports-Experiences-for-All
- Caplight: https://www.caplight.com/company/leagueapps · CB Insights: https://www.cbinsights.com/company/leagueapps/financials · ZoomInfo: https://www.zoominfo.com/financial/leagueapps/347528828
- LeagueApps Facilities FAQ (RecTimes): https://leagueapps.notion.site/LeagueApps-Facilities-FAQ-s-0b68f80fc56b4606a42eb7bebbbc55a6
- Yespress (secondary): https://yespress.io/leagueapps
- FundPlay grant page: https://join.leagueapps.com/fundplay-software-grant · 2022 Impact Report: https://join.leagueapps.com/hubfs/LeagueApps-ImpactReport-2022.pdf

**Product, pricing and help**
- Pricing: https://leagueapps.com/pricing/
- Clubs: https://leagueapps.com/clubs
- Hockey: https://leagueapps.com/sport/hockey/
- Facilities: https://leagueapps.com/youth-sports-management-platform/facilities
- Design Shop: https://join.leagueapps.com/designshop · Build process PDF: https://designacademy.leagueapps.com/wp-content/uploads/2025/11/LeagueApps-Design-Shop-Web-Site-Build-Process.pdf
- Payment-processing blog post: https://leagueapps.com/blog/merchant-account-payment-gateways/ · 2012 processing-fee post: https://leagueapps.com/?p=1362
- Help: USA Hockey Member Verifications: https://support.leagueapps.com/hc/en-us/articles/1500004565681-USA-Hockey-Member-Verifications
- Help: Program Pricing Options: https://support.leagueapps.com/hc/en-us/articles/360039865613-Program-Pricing-Options-and-Configurations
- Help: Create payment plans: https://support.leagueapps.com/hc/en-us/articles/360039863373 · Register for a payment plan: https://support.leagueapps.com/hc/en-us/articles/360039863053-How-to-register-for-a-payment-plan
- Help: Register your children: https://support.leagueapps.com/hc/en-us/articles/360039862953-How-to-register-your-children-for-a-program
- Help: Tournament setup: https://support.leagueapps.com/hc/en-us/articles/20798190416023
- Org-published Parent Guide: https://cdn.shopify.com/s/files/1/0589/5454/7407/files/LeagueApps_Parent_Guide.pdf · Org FAQ: https://mobasketball.leagueapps.com/pages/faq

**Reviews and sentiment**
- App Store, LeagueApps Play: https://apps.apple.com/us/app/leagueapps-play/id1534160239
- JustUseApp review aggregation: https://justuseapp.com/en/app/1534160239/leagueapps-play/reviews
- AppWisp (Android): https://appwisp.com/app/android/com.leagueapps.mobile.client · Grand Screen: https://grand-screen.com/apps/leagueapps-play/
- Trustpilot: https://www.trustpilot.com/review/leagueapps.com
- Capterra: https://www.capterra.com/p/127065/LeagueApps/reviews/ · G2: https://www.g2.com/products/leagueapps · Software Advice: https://www.softwareadvice.com/club-management/leagueapps-profile/reviews/

**Hockey competitive context**
- Zipdo hockey software roundup: https://zipdo.co/best/hockey-league-management-software/
- TeamSnap USA Hockey verification: https://helpme.teamsnap.com/article/1415-registration-set-up-usa-hockey
- Madison Capitols AAA (Crossbar): https://madisoncapitols.com.app.crossbar.org/program/aaa-winter-season/10099
- Edge AAA Hockey (SportsEngine): https://www.sportsengine.com/org/edge-aaa-hockey
