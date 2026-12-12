# RINQ Vendor Options: Alternatives to the Current Stack

*Draft v0.1, 2026-12-11. Companion to [costs-and-vendors.md](costs-and-vendors.md). Prices come from vendor pricing pages checked on 2026-12-11. Anything we couldn't confirm on the vendor's own page is marked **(unverified)**. Prices change often, so re-check before you sign anything.*

**Context:** ~400 members in ~200 households, 1 sheet, application-only club in Pennsylvania. Billing is a monthly house-account invoice. The app holds minors' waivers and medical forms, texts and emails members, and runs a front-desk POS. One developer. **Simplicity and low fixed cost matter most.**

---

## At a glance

| # | Category | Current | Verdict |
|---|---|---|---|
| 1 | Hosting / DB / storage | Railway | **Keep**, and add offsite Postgres dumps (Railway has no documented point-in-time recovery). |
| 2 | Auth | Better Auth (self-hosted) | **Keep.** Auth.js has merged into it and Lucia is deprecated. |
| 3 | Payments / invoicing / POS | Stripe | **Keep**, for API and one-system reasons. Helcim is cheaper on both ACH and cards (~$500–2,100/yr). The Stripe nonprofit discount almost certainly doesn't apply. |
| 4 | SMS | Twilio | **Keep, but don't use Twilio Verify.** Send codes as plain SMS, or default to email sign-in links. |
| 5 | Email | Resend | **Keep.** Apply for the 50% nonprofit discount if eligible. |
| 6 | Analytics / errors / uptime | PostHog, Sentry | **Keep both, and add Better Stack (free) for uptime + status page.** Turn off or mask session replay. |
| 7 | Background checks | NCSI + Checkr | **Change the baseline: track Pennsylvania's Act 153 clearances first.** They're likely legally required for covered roles (confirm with counsel). Keep NCSI. Checkr may become optional. |
| 8 | Not yet considered | — | Add: waivers (build on DocuSeal or in-house), offsite backups (Backblaze B2 / R2), uptime/status page, a password manager. Defer door access, push notifications, and help desk. |

---

## 1. Hosting, database, storage

**What matters here:** one bill, managed Postgres with good backups, S3-style storage for waiver PDFs, and low fixed cost.

| Vendor | Price for a tiny production app | Backups / PITR | Storage | BAA / SOC 2 | Fit for RINQ |
|---|---|---|---|---|---|
| **Railway** (current) ([pricing](https://railway.com/pricing), [backups](https://docs.railway.com/reference/backups)) | Pro $20/mo per workspace, includes $20 usage | Daily, weekly and monthly snapshots on Pro (retained 6 / 27 / 89 days). **No PITR documented.** | Buckets $0.015/GB-mo, free egress | SOC 2 Type II claimed; **BAA only on Enterprise** ([compliance](https://docs.railway.com/enterprise/compliance)) | Simplest all-in-one. Close the backup gap yourself. |
| **Render** ([pricing](https://render.com/pricing)) | Workspace Pro $25/mo + web service from $7 + Postgres from $6 ≈ $40+ | **PITR: 3 days (Hobby), 7 days (Pro+)** | No object storage (disks $0.25/GB), so you'd need R2/S3 | SOC 2 all plans; BAA needs Scale ($499/mo) plus a 20% premium | Better backups, but costs more and still needs separate storage. |
| **Fly.io** ([pricing](https://fly.io/pricing?view=full)) | Machine ~$2–5 + Managed Postgres Basic **$38** (includes PITR) ≈ $45 | PITR on MPG Basic+ | Tigris (price **unverified**) | **Free BAA on every plan**; SOC 2 on paid plans | Cheapest route *if* you ever need a BAA. More ops surface than Railway. |
| **Vercel + Neon** ([Vercel](https://vercel.com/pricing), [Neon](https://neon.com/pricing)) | Vercel Pro $20 + Neon Launch ~$15–22 (pay-as-you-go) | Neon Launch: up to 7-day restore window | Vercel Blob from $0.023/GB | Neon BAA/SOC 2 on Scale only; Vercel BAA +$350/mo | Two vendors and serverless quirks (long jobs, cron, webhooks). Not worth it here. |
| **Supabase all-in-one** ([pricing](https://supabase.com/pricing)) | Pro $25/mo (DB + auth + storage) | Daily backups (7 days); **PITR add-on $100/mo** | 100 GB included | SOC 2 report on Team ($599); HIPAA add-on Team+ | Attractive bundle, but its auth has no household model and PITR is expensive. |

**Verdict: keep Railway.** It's the simplest option at the lowest fixed cost. Two actions:
1. **Add a nightly `pg_dump` to an offsite bucket** (Backblaze B2 or Cloudflare R2, see §8). Railway snapshots live inside Railway and have no PITR. A dump costs pennies and covers "a bad migration deleted data at 3pm."
2. **The BAA question.** A skating club generally isn't a HIPAA covered entity, so a BAA is probably *not* legally required for medical forms. That's our reading, not legal advice, so ask counsel during the legal review. If counsel says you need one, **Fly.io (free BAA)** is the cheapest switch, not Railway Enterprise.

---

## 2. Auth library (families and minors)

**The model we need:** one guardian login manages several minor *profiles*. Minors usually have no login of their own. We need household-level roles (primary payer, second guardian) and staff roles. **No vendor models minors natively.** In every option, households, guardianship, and minors live in RINQ's own tables, and the auth system only knows "this login is Person X." That makes heavy hosted auth less valuable.

| Option | Price | Hosting | Passkeys / magic link / SMS OTP | Orgs / roles | Fit |
|---|---|---|---|---|---|
| **Better Auth** (current) ([site](https://better-auth.com), [pricing](https://better-auth.com/pricing)) | Free OSS. Optional hosted dashboard: Pro $20/mo | Self-hosted in our Postgres | All three, via plugins | Organization plugin with roles | Best fit. User rows sit beside the household tables, with no per-user fee. **Acquired by Vercel (July 2026)**; the founders say it stays OSS and framework-agnostic ([announcement](https://vercel.com/blog/vercel-acquires-better-auth)). |
| **Auth.js / NextAuth** ([joins Better Auth](https://better-auth.com/blog/authjs-joins-better-auth)) | Free | Self-hosted | Magic link yes; passkeys **(unverified)** | None built in | Not recommended. Joined Better Auth in Sep 2025 and is in maintenance mode. The maintainers recommend Better Auth for new projects. |
| **Lucia** ([site](https://lucia-auth.com)) | Free | — | — | — | Not recommended. Deprecated March 2025, now a learning resource. Only relevant if you want to hand-roll sessions (Oslo/Arctic, **unverified**). |
| **Supabase Auth** ([pricing](https://supabase.com/pricing)) | Free to 50k MAU; Pro includes 100k | Hosted (or self-host) | Magic link and phone OTP; **passkeys experimental** | None; you'd use your own tables + RLS | Only makes sense if you move everything to Supabase. |
| **Stytch** ([pricing](https://stytch.com/pricing)) | Free to 10k MAU; paid rates **unverified** | Hosted | Not checked **(unverified)** | B2B organizations | B2B-oriented. **Twilio announced it would acquire Stytch (Oct 2025)** ([Twilio](https://twilio.com/en-us/blog/company/news/twilio-to-acquire-stytch)), so the roadmap is uncertain. |
| **WorkOS AuthKit** ([pricing](https://workos.com/pricing)) | Free to 1M MAU | Hosted | Passkeys and magic auth; SMS **unverified** | Built for B2B SSO orgs | Generous free tier, but built for enterprise SSO, not families. |
| **Clerk** (previously rejected) ([pricing](https://clerk.com/pricing)) | Free to 50k; Pro $25/mo; **passkeys and SMS are Pro+** | Hosted | All, on Pro | Orgs, max 20 members each on free | Still a poor fit: guardian/minor data would split across two systems. |

**Verdict: keep Better Auth.** The Vercel acquisition is a mild watch item, not a reason to switch. Pin versions, and keep all household logic in RINQ's own tables so the auth library can be swapped. Default to **email magic links and passkeys**, and keep SMS OTP as a fallback (see §4 on cost).

---

## 3. Payments, invoicing, POS

**What matters here:** a monthly house-account invoice, ACH-first collection, saved bank accounts, online cards, a front-desk reader, and the best API for one developer. Volume is about $250k/yr (~$21k/mo).

| Vendor | Cards (online / in person) | ACH | Invoicing | Reader | Monthly fee | Fit |
|---|---|---|---|---|---|---|
| **Stripe** (current) ([pricing](https://stripe.com/pricing), [invoicing](https://stripe.com/invoicing/pricing), [Terminal](https://stripe.com/terminal)) | 2.9% + 30¢ / 2.7% + 5¢ | **0.8%, capped at $5** | +0.4% (Starter) | M2 $59, S700/S710 $299 | $0 | Best API by far. Invoicing, customer balance, saved ACH (Financial Connections) and Terminal are one system. |
| **Helcim** ([pricing](https://www.helcim.com/pricing/)) | Interchange + 0.50% + 25¢ / interchange + 0.40% + 8¢ (under $50k/mo) | 0.5% + 50¢, capped at **$8** | Included | Card Reader $199; Smart Terminal $349 | $0 | **Cheaper on both ACH and cards at our invoice sizes**, and no separate invoicing fee (see the math below). Interchange-plus also opens the charity-interchange route. Smaller API ecosystem; no equivalent of Stripe Financial Connections instant bank verification **(unverified)**. |
| **Square** ([pricing](https://squareup.com/us/en/pricing), [invoices](https://squareup.com/us/en/invoices/pricing)) | 3.3% + 30¢ / 2.6% + 15¢ (Free plan); 2.9% + 30¢ / 2.5% + 15¢ on Plus ($49/mo) | 1%, $1 min (whether the $10 cap applies to all plans is **unclear**) | Included; advanced features need Plus at $49/mo | Hardware prices **unverified** | $0–49 | Great off-the-shelf POS. Weaker for custom house-account billing; online cards cost more. |
| **Adyen** ([pricing](https://www.adyen.com/pricing)) | Interchange++ + 0.60% + 13¢ | 13¢ + 27¢ | Not assessed | Not assessed | Industry minimum invoice (amount **unverified**) | Not recommended. Built for large merchants. |
| **GoCardless** (ACH only) ([pricing](https://gocardless.com/en-us/pricing/)) | — | 0.5% + 5¢, capped at $5 (Standard); 25% charity discount on some fees | Recurring pulls, not invoices | — | $0 | Cheaper ACH: ~0.5% + 5¢ vs Stripe's 0.8%, so roughly **$50/mo saved on $21k of ACH**. But it's a second processor to reconcile, and cards and invoices stay on Stripe anyway. Not worth it at this size. |
| **Plaid + Dwolla** ([Plaid](https://plaid.com/pricing/), [Dwolla](https://www.dwolla.com/pricing)) | — | Dwolla: custom/sales-only pricing | You build it | — | Sales minimums **(unverified)** | Not recommended. Too much integration work for one developer at this volume. |

**Nonprofit discounts, honestly:**
- **Stripe's nonprofit rate** requires that **at least 80% of volume be tax-deductible donations**. Membership dues, ice time, and lessons don't count ([Stripe support](https://support.stripe.com/questions/fee-discount-for-nonprofit-organizations)). **The club almost certainly does not qualify.**
- **Visa/Mastercard charity interchange** (~1.35% + 5¢ on Visa; figure from secondary sources, **unverified**) needs 501(c)(3)-style classification, a charity MCC (8398), and an interchange-plus processor such as Helcim. A skating club's dues likely don't fit MCC 8398. Ask, but don't count on it.
- **Pennsylvania surcharging:** we found no PA statute banning credit-card surcharges. Card-network rules cap surcharges (~3%) and forbid them on debit **(unverified; have counsel confirm)**.

**Fee math, Stripe vs Helcim** (Stripe = payment fee + 0.4% Invoicing; Helcim has no invoicing fee):

| Payment | Stripe ACH | Helcim ACH | Stripe card (online) | Helcim card (online)* |
|---|---|---|---|---|
| Typical monthly invoice (~$105) | ~$1.26 | ~$1.03 | ~$3.77 | ~$2.88 |
| $1,000 season pass | $9.00 (ACH capped at $5) | $5.50 | $33.30 | ~$25.25 |
| Month at ~$21k, all ACH / all card | ~$250 | ~$205 | ~$750 | ~$575 |

*Helcim card figures assume ~2.0% average interchange, which varies by card mix (**estimate, unverified**).

**Verdict: keep Stripe, but know what it costs.** Helcim is cheaper on *both* ACH and cards at our invoice sizes, roughly **$500–2,100/yr** depending on payment mix, largely because Stripe adds 0.4% Invoicing on top. We still recommend Stripe for a one-developer build: one well-documented API covers invoices, customer balance (house account), saved bank accounts with instant verification, and Terminal, and Claude Code knows it extremely well. That saves more in developer time than the fee gap. **Revisit Helcim** if fees become a board-level concern, or if the club qualifies for charity interchange. Either way, the biggest lever is ACH adoption: an all-ACH month is ~$250 in Stripe fees versus ~$750 all-card.

---

## 4. SMS

**What matters here:** ~3,000 segments/month to ~350 phones, 10DLC registration, and sign-in codes.

| Vendor | Outbound US SMS | Number | OTP product | ~Monthly at 3k segments* | Fit |
|---|---|---|---|---|---|
| **Twilio** (current) ([SMS](https://www.twilio.com/en-us/sms/pricing/us), [Verify](https://www.twilio.com/en-us/verify/pricing)) | $0.0083 + carrier fee ($0.0035–0.005) | $1.15/mo | **Verify: $0.05 per success + $0.0083 per SMS** | ~$41 | Best docs and SDKs. Verify is the expensive part. |
| **Telnyx** ([pricing](https://telnyx.com/pricing/messaging)) | $0.004 + same carrier fees | $1/mo | Verify ~$0.03–0.05 (page contradicts itself) | ~$27 | Half the per-message price. Good API, smaller ecosystem. |
| **Plivo** ([pricing](https://www.plivo.com/sms/pricing/us/)) | $0.0077 + carrier fees | $0.50/mo | Verify pricing **unverified** | ~$37 | Twilio-like, with marginal savings. |
| **Amazon End User Messaging** ([pricing](https://aws.amazon.com/end-user-messaging/pricing/)) | Per-SMS rate in a CSV **(unverified)** | $1/mo; campaign $2–10/mo | None comparable | ~similar | Heavy AWS/IAM setup. Not worth it for one developer. |
| **Vonage / Bandwidth** | Vonage ~$0.008 **(unverified: Vonage's [pricing page](https://www.vonage.com/communications-apis/sms/pricing/) blocked automated access)**; Bandwidth $0.004 + fees, sales-led ([Bandwidth](https://www.bandwidth.com/pricing/)) | — | Vonage Verify ~$0.057 **(unverified)** | — | Not recommended. Sales-oriented or no advantage. |

*Includes carrier fees, one number, and a low-volume campaign fee; excludes one-time 10DLC registration.

**Verdict: keep Twilio, but don't use Twilio Verify for sign-in codes.** Generate the codes yourself (Better Auth's phone-number plugin does this) and send them as plain SMS: about $0.0125 per code instead of about $0.058. Better still, make **email magic links or passkeys the default** and SMS the fallback. Telnyx would save only ~$10–15/mo, which doesn't justify redoing the 10DLC registration. Revisit if volume grows 5x.

---

## 5. Email (transactional and marketing)

**What matters here:** ~5–10k transactional emails/month (with a ~200-invoice spike on invoice day), plus newsletters to ~400–1,000 contacts.

| Vendor | Transactional | Marketing / newsletters | One product for both? | Nonprofit | Fit |
|---|---|---|---|---|---|
| **Resend** (current) ([pricing](https://resend.com/pricing), [nonprofits](https://resend.com/nonprofits)) | Free 3k/mo, capped at 100/day; **Pro $20 for 50k** | **Free up to 1,000 contacts**; $40 for 5k | | **50% off paid plans** | Fits our volume at ~$20 (or ~$10 with the discount). React Email works well with Claude Code. |
| **Postmark** ([pricing](https://postmarkapp.com/pricing)) | $15 for 10k; overage $1.20–1.80 per 1k | Broadcast streams (newsletter tooling not assessed, **unverified**) | Partly | None listed | Best transactional deliverability reputation. Costs more, and newsletters are clunkier. A good fallback if invoices land in spam. |
| **Amazon SES** ([pricing](https://aws.amazon.com/ses/pricing/)) | **$0.10 per 1k** (~$1/mo) | None; you build lists, unsubscribe handling, UI | No | — | Cheapest, but you'd build unsubscribe and bounce handling yourself. Not worth the developer time. |
| **SendGrid** ([pricing](https://www.twilio.com/en-us/products/email-api/pricing)) | No permanent free plan (60-day trial); Essentials from $19.95 | Marketing Campaigns from $15/mo | Two products | — | Not recommended. No advantage over Resend, and the bill is split. |
| **Loops** ([pricing](https://loops.so/pricing)) | Included | Free to 1k contacts / 4k sends; then $49/mo | | — | Nice newsletter UX, but our send volume pushes us to $49. |
| **Mailgun** ([pricing](https://www.mailgun.com/pricing/)) | Basic $15 for 10k; Foundation $35 for 50k | Marketing features not assessed **(unverified)** | No | — | No advantage. |

**Verdict: keep Resend.** Apply for the **50% nonprofit discount** if the club qualifies, which depends on its tax status (see Top 5). Set up SPF, DKIM and DMARC on day one, and send invoices from a subdomain (e.g. `billing.`) so newsletter complaints can't hurt invoice delivery. Postmark is the fallback if invoice deliverability ever becomes a problem.

---

## 6. Analytics, error monitoring, uptime

### 6a. Product analytics

| Vendor | Price | Privacy / minors | Fit |
|---|---|---|---|
| **PostHog** (current) ([pricing](https://posthog.com/pricing)) | Free: 1M events, 5k session replays/mo; nonprofit 15% off | US or EU cloud. Session replay can capture screens showing minors' medical data unless masked. | Generous free tier, and it also gives you feature flags and surveys. |
| **Plausible** ([pricing](https://plausible.io/#pricing)) | From $9/mo (10k pageviews) | Cookieless; no personal data | Page-level stats only; no funnels on logged-in users. |
| **Umami** ([pricing](https://umami.is/pricing)) | Cloud free to 100k events; self-host free (MIT) | Cookieless | Simple and free. Same limits as Plausible. |

**Verdict: keep PostHog, configured conservatively.** Turn session replay **off** (or mask all inputs and text) on member and medical pages. Don't send names or dates of birth as event properties; identify users by internal ID only.

### 6b. Error monitoring

| Vendor | Price | Notes |
|---|---|---|
| **Sentry** (current) ([pricing](https://sentry.io/pricing/)) | Developer free (1 user, 5k errors); Team $26–29/mo | Industry standard with strong Next.js/Node support. **Scrub PII** (request bodies on medical and waiver routes). |
| **Better Stack** ([pricing](https://betterstack.com/pricing)) | Free: 100k exceptions, 3 GB logs, 10 monitors, 1 status page | Could consolidate errors, logs and uptime under one vendor. Its error tracking is younger than Sentry's. |
| **Highlight.io** | — | Not recommended. **Shut down.** Acquired by LaunchDarkly; hosted service ended 2026-02-28 ([notice](https://www.highlight.io/blog/launchdarkly-migration)). |
| **Bugsnag (SmartBear)** ([pricing](https://www.bugsnag.com/pricing/)) | Free: 1 user, 7.5k events; paid prices **unverified** | No advantage. |
| **PostHog error tracking** | Free 100k exceptions/mo (already in PostHog) | Viable "one fewer vendor" option, but less mature than Sentry. |

**Verdict: keep Sentry (free).**

### 6c. Uptime and status page (not in the current stack)

| Vendor | Free tier | Paid |
|---|---|---|
| **Better Stack** ([pricing](https://betterstack.com/pricing)) | 10 monitors, 1 status page | $29+/mo responder licence |
| **UptimeRobot** ([pricing](https://uptimerobot.com/pricing/)) | 50 monitors at 5-min checks, 1 status page; the page currently says "personal and commercial" | Solo $12/mo |
| **Instatus** ([pricing](https://instatus.com/pricing)) | 15 monitors at 2-min checks | Pro $15–20/mo |
| **OpenStatus** ([pricing](https://www.openstatus.dev/pricing)) | 1 monitor | $25–30/mo |

**Verdict: add Better Stack free or UptimeRobot free.** Payments and invoice day make "is it up?" alerts worth having, and a status page (`status.<club domain>`) cuts "is the app down?" emails.

---

## 7. Background checks

**Important finding: Pennsylvania law sets the baseline, not vendor choice.** Under PA's Child Protective Services Law (Act 153), adults responsible for children's welfare in a youth program, including employees and many volunteers, need **state clearances, renewed every 60 months.** RINQ should track these alongside the federation checks. *Confirm with counsel exactly which roles are covered.*

| Check | Cost | Who | Source |
|---|---|---|---|
| **PA Child Abuse History Clearance** (DHS) | $13 for employees; **free for volunteers** | Employees and covered volunteers | [pa.gov](https://www.pa.gov/services/dhs/request-a-child-abuse-history-clearance) |
| **PA State Police criminal check** (PATCH) | $22 for employees; **free for volunteers** | Employees and covered volunteers | [pa.gov](https://www.pa.gov/services/psp/request-a-criminal-history-background-check) |
| **FBI fingerprint check** (IdentoGO) | $27.95 for employees; **$25.95 for volunteers** (from Oct 1, 2026; some pa.gov pages still show older $24.95 / $22.95 figures) | All employees; only some volunteers. Volunteers who've lived in PA for 10 years may sign a waiver instead **(waiver unverified on pa.gov)** | [pa.gov](https://www.pa.gov/agencies/dhs/resources/keep-kids-safe/child-abuse-clearances/fbi-fingerprinting) |

**Vendor alternatives for checks beyond the PA clearances:**

| Vendor | Price | Fit |
|---|---|---|
| **NCSI via USA Hockey / USFS** (current) | ~$30, usually paid by the coach; USFS pricing for 2026-27 **unverified** ([USFS FAQ](https://www.usfigureskating.org/sites/default/files/media-files/Compliance%20FAQ.pdf)) | Mandatory for registered coaches. Not optional. |
| **Checkr** (current) ([pricing](https://checkr.com/pricing)) | Basic $29.99 / Essential $59.99 / Complete $94.99, plus court fees | Best API. Overlaps the PA clearances for staff, but adds a national search, which matters for volunteers who skip the FBI check via the PA-residency waiver. |
| **NCSI direct** ([pricing](https://solutions.ncsisafe.com/pricing)) | $16 / $23 / $35, plus a one-time setup fee (amount **unverified**) | Cheaper than Checkr; same vendor the federations use. Little or no API. |
| **JDP** ([site](https://www.jdp.com/?p=2792)) | Quote only | Includes a SafeSport disciplinary-database search. Used by Little League. |
| **Sterling Volunteers / First Advantage** | Quote only **(unverified)** | Volunteer-focused, but sales-led. No advantage at ~10 checks/yr. |

**Verdict: change the baseline.** RINQ's clearance tracker should model **PA DHS + PSP + FBI**, with renewal at least every 60 months counted from the *oldest* clearance date (per [DHS guidance](https://www.pa.gov/agencies/dhs/resources/keep-kids-safe/child-abuse-clearances)), for every covered adult. Add **NCSI** for USA Hockey and USFS registrants, plus a **SafeSport training** expiry. Whether Checkr is still needed depends on counsel and the club's insurer. Keep it for anyone without a national search (e.g. volunteers using the PA-residency waiver), where Checkr Basic ($29.99) is enough. The ~$300–800/yr Checkr budget in costs-and-vendors.md **may shrink** but probably won't disappear. Employees' three PA clearances cost ~$63 each every 5 years.

---

## 8. Categories we may not have considered

| Category | Options and prices | Recommendation |
|---|---|---|
| **E-signature / waivers** | **Build it**: guardian signs in-app with an audit trail (timestamp, IP, document hash, signer ID), then RINQ renders a PDF. **DocuSeal**: OSS self-host free; cloud API $0.20 per document ([pricing](https://www.docuseal.com/pricing)). **Smartwaiver**: $19–199/mo **(unverified)** ([pricing](https://www.smartwaiver.com/pricing)). **Dropbox Sign API**: from $75/mo for 50 requests ([pricing](https://sign.dropbox.com/products/dropbox-sign-api/pricing)). **Documenso**: $25–250/mo ([pricing](https://documenso.com/pricing)). | **Build in-app** (ESIGN/UETA only need intent, consent, attribution and a retained copy). Use **DocuSeal cloud** if you want a third-party audit trail: $0.20 per completion **plus a $20/mo Pro seat** for embedded signing, so ~$240 + ~$80 ≈ **$320/yr** for ~400 waivers. Guardians sign for minors; **have counsel review the waiver text**, since enforceability of a parent's waiver for a minor varies by state. |
| **Door / access control** | **Kisi**: software from $99/mo; controller $850, reader $475 per door ([pricing](https://www.getkisi.com/pricing)). **Brivo**: ~$15–50 per door/mo plus $1.5–3.5k per door installed **(unverified)**. **Avigilon Alta (Openpath)**: ~$5–20 per reader/mo, ~$2.5–5k per door installed **(unverified)**. | **Defer.** Only worth it if the club wants member self-entry. If it does, Kisi has the cleanest open API. |
| **Push notifications** | **Web Push** (VAPID; free; iOS 16.4+ needs the site installed to the home screen). **FCM**: free ([pricing](https://firebase.google.com/pricing)). **Expo**: push free **(unverified)**; EAS from $19/mo ([pricing](https://expo.dev/pricing)). **OneSignal**: free to 1k mobile MAU ([pricing](https://onesignal.com/pricing)). | **Defer.** SMS and email cover v1. If added later, use standard Web Push from a PWA (free). |
| **Accounting** | **QuickBooks Online**: $38–340/mo; TechSoup offers Plus/Advanced for ~$80–170/yr to 501(c)(3)s **(unverified)** ([pricing](https://quickbooks.intuit.com/pricing/)). **Xero**: $27–97/mo ([pricing](https://www.xero.com/us/pricing-plans/)). **Wave**: $0–19/mo ([pricing](https://www.waveapps.com/pricing)). | **Use whatever the club's bookkeeper already uses** (most likely QBO). Integrate by exporting Stripe payouts. Stripe has a QBO connector; a direct RINQ→QBO sync is a later phase. |
| **Payroll** | **Gusto**: Simple $49 + $6/person ([pricing](https://gusto.com/product/pricing)). **ADP RUN**: ~$79 + $4/employee **(unverified)**. **Rippling**: from $8/employee + base ([pricing](https://www.rippling.com/pricing)). | **Gusto** if the club needs one: simplest, with a good API for importing hours from RINQ's staff tracking later. Otherwise keep the current provider. |
| **Offsite backups** | **Backblaze B2**: $6.95/TB-mo, first 10 GB free ([pricing](https://www.backblaze.com/cloud-storage/pricing)). **Cloudflare R2**: $0.0185/GB-mo, free egress, 10 GB free ([pricing](https://developers.cloudflare.com/r2/pricing/)). | **Add now. ~$0/mo.** Nightly encrypted `pg_dump` plus a bucket mirror to B2 or R2, in a different provider from Railway. Turn on object lock / versioning **(B2 object-lock pricing unverified)**. |
| **PDF generation** (invoices, waivers, receipts) | **@react-pdf/renderer** (MIT, no browser). **Playwright/Puppeteer** (needs Chromium). **DocRaptor**: $15–75/mo ([pricing](https://docraptor.com/signup)). **PDFMonkey**: €0–15/mo ([pricing](https://pdfmonkey.io/pricing)). | **@react-pdf/renderer, in-app.** Free, no extra service, and works on Railway. Note Stripe already renders invoice PDFs. |
| **Address validation / maps** | **Google Maps Platform**: Places Autocomplete sessions free; Address Validation $17 per 1k after 5k free/mo ([pricing](https://developers.google.com/maps/billing-and-pricing/pricing)). **Mapbox** ([pricing](https://www.mapbox.com/pricing)). **Geoapify**: free 3k/day ([pricing](https://www.geoapify.com/pricing/)). **Smarty**: from $552/yr ([pricing](https://www.smarty.com/pricing/us-address-verification)). | **Google Places Autocomplete on the application form**, which stays inside the free tier at our volume. Skip full validation. |
| **AI API for in-app features** | **Anthropic API** ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)): per million tokens, Haiku 5.5 $0.10 in / $0.50 out (prompts up to 100k tokens; $0.50 / $2.50 above); Sonnet 5.5 $2 / $10; Batch 50% off. | **Defer until there's a concrete feature** (e.g. drafting closure texts, summarizing applications). At this scale cost is negligible (likely <$5/mo). **Never send medical-form data** without a deliberate privacy review. |
| **Customer support / help desk** | **Google Groups collaborative inbox** (free with Workspace). **Help Scout**: free for 5 users, 25 contacts/mo; Standard $25/user ([pricing](https://www.helpscout.com/pricing/)). **Zendesk**: $19+/agent ([pricing](https://www.zendesk.com/pricing/)). **Freshdesk**: no free plan now. | **Shared inbox (Google Group).** A club this size doesn't need a ticketing tool. |
| **Status page** | See §6c. | **Better Stack or UptimeRobot free status page.** |
| **Password manager (staff)** | **Bitwarden Teams**: $4/user/mo ([pricing](https://bitwarden.com/pricing/business/)). **1Password Teams Starter**: $24.95/mo for up to 10 users ([pricing](https://1password.com/business-pricing)). 1Password has a nonprofit discount (amount not listed); Bitwarden's is **unverified**. | **Add Bitwarden Teams or 1Password Starter.** Shared front-desk, Stripe and Twilio credentials shouldn't live in a spreadsheet. |
| **App secrets** | **Railway env vars** (free). **Doppler**: free for 3 users ([pricing](https://www.doppler.com/pricing)). **Infisical**: free / self-host ([pricing](https://infisical.com/pricing)). | **Railway's built-in variables.** Enough for one developer. |
| **Staff email / docs** | **Google Workspace for Nonprofits**: free base edition; Business Standard $3.50/user ([offer](https://www.google.com/nonprofits/offerings/workspace/)). Requires charitable status verified by Goodstack ([eligibility](https://www.google.com/nonprofits/eligibility/)). **Microsoft 365**: free Business Premium grant **ended July 2025**; now up to 300 free Business Basic seats plus up to 75% off Premium ([Microsoft](https://partner.microsoft.com/asset/collection/microsoft-365-business-premium-and-office-365-e1-grant-discontinuation)). | **Keep whatever the club already uses.** If it's a 501(c)(3), Google Workspace for Nonprofits is free. A **501(c)(7) social club likely doesn't qualify**, so budget for regular Workspace pricing **(not checked; unverified)**. |

---

## Recommended stack

| Need | Recommendation | Change from today | Est. monthly |
|---|---|---|---|
| Hosting, DB, storage | **Railway Pro** | Keep | $20–40 |
| Offsite backups | **Backblaze B2 or Cloudflare R2** (nightly `pg_dump` + bucket mirror) | **New** | ~$0–1 |
| Auth | **Better Auth**, self-hosted; magic link + passkey first, SMS fallback | Keep | $0 |
| Payments, invoicing, POS | **Stripe** (ACH-first; M2 or S700 reader) | Keep | % of volume |
| SMS | **Twilio Programmable SMS** (not Verify) | Keep vendor, **change usage** | ~$40 |
| Email | **Resend Pro** (nonprofit 50% if eligible) | Keep | $10–20 |
| Analytics | **PostHog** (replay off/masked; no PII in events) | Keep, **configure** | $0 |
| Errors | **Sentry** Developer (PII scrubbing) | Keep | $0 |
| Uptime + status page | **Better Stack** or **UptimeRobot** free | **New** | $0 |
| Background checks | **PA clearances (DHS/PSP/FBI)** + **NCSI** via federations; Checkr optional | **Change baseline** | ~$0 (mostly paid by individuals) |
| Waivers / e-sign | **In-app signing** (+ optional DocuSeal: $20/mo seat + $0.20/doc) | **New** | $0 (or ~$27 with DocuSeal) |
| PDFs | **@react-pdf/renderer** | **New** (library) | $0 |
| Address autocomplete | **Google Places Autocomplete** | **New** | $0 |
| Password manager | **Bitwarden Teams** or **1Password Teams Starter** | **New** | ~$12–25 |
| Accounting / payroll | Club's existing tools (QBO / Gusto likely) | — | Not RINQ's cost |
| Door access, push, help desk, AI | **Defer** | — | — |

Net effect on running costs versus costs-and-vendors.md: roughly **+$15–25/mo** (password manager), plus ~$0–27/mo if DocuSeal is used. Sending codes as plain SMS doesn't reduce the existing budget, since that already assumed plain segments. It *avoids* a ~$30–60/mo increase if someone reaches for Twilio Verify. The Checkr line may shrink, depending on counsel and the insurer.

---

## Top 5 things to decide

1. **What is the club's tax status: 501(c)(3), 501(c)(7), or something else?** It decides eligibility for Resend's 50% discount, Google Workspace for Nonprofits, TechSoup QuickBooks, PostHog/GoCardless discounts, and any charity interchange. It does **not** unlock Stripe's nonprofit rate, which needs 80% donations.
2. **Which roles need PA Act 153 clearances?** Confirm with counsel, then decide whether Checkr is still needed at all. This changes RINQ's clearance data model (three PA clearances with 60-month expiry, plus NCSI, plus SafeSport).
3. **Do the medical forms need HIPAA-grade hosting (a BAA)?** Probably not for a club, but get it in writing from counsel. If yes, the cheapest switch is **Fly.io** (free BAA), not Railway Enterprise. Either way, implement **offsite backups** now.
4. **What's the default sign-in method?** We recommend email magic link + passkey first and SMS code as a fallback, with codes sent as plain Twilio SMS rather than Twilio Verify. This drives SMS cost and 10DLC campaign type.
5. **Card-fee policy:** absorb card fees, add a surcharge (have counsel confirm PA rules; never on debit), or offer an ACH discount. At ~$250k/yr the gap between all-ACH and all-card is ~$6,000/yr, which is larger than every software line in this document combined.

---

### Things we couldn't verify

- Railway PITR (none documented) and the currency of its SOC 2 report.
- Fly.io Tigris storage pricing.
- Stytch paid pricing; WorkOS SMS / orgs.
- Square hardware prices and the ACH cap.
- Adyen minimums; Plaid Auth per-call price; Dwolla pricing.
- Visa charity interchange rate (secondary sources only); the Helcim card estimate assumes ~2.0% average interchange.
- PA surcharge rules (secondary sources only).
- USFS 2026-27 NCSI fee and validity; NCSI direct setup fee.
- The FBI 10-year-PA-residency waiver for volunteers.
- Vonage and Brevo pricing (pages blocked); Telnyx Verify (page inconsistent); Plivo Verify (404).
- Smartwaiver pricing (page blocked); Dropbox Sign tables (garbled).
- Brivo and Avigilon pricing (third-party estimates only); Expo push being free; Bugsnag paid tiers.
- ADP pricing; TechSoup QBO fee; nonprofit percentages for 1Password and Bitwarden; Microsoft 365 nonprofit Premium price.
- PostHog cookieless mode and replay-masking specifics.
