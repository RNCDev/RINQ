# RINQ Costs and Vendors (Wissahickon, ~400 members)

*Draft v0.1, 2026-12-11. These are estimates. Prices change, so confirm each one on the vendor's pricing page before committing. The sizing assumes **~400 members (counted per person) in ~200 billing households**, 1 sheet, and a small staff.*

---

## Summary

| | Monthly | One-time / yearly |
|---|---|---|
| **Software and services** (excluding payment fees) | **~$180–330 / month** | |
| **Payment fees** (Stripe) | A percentage of money collected; see section 3 | |
| **Hardware** (front desk) | | **~$600–1,200 one-time** |
| **Setup** (SMS registration, domain, legal review) | | **~$1,100–3,100 one-time**, then ~$20/yr for the domain |
| **Background checks** | Coaches pay NCSI through their governing body; **Pennsylvania clearances** (Act 153) for covered staff and volunteers, ~$0–63 per person every 5 years | |

Claude Code Max is the largest fixed line, and it covers *building* RINQ, not running it. Without it, running costs are about **$80–130/month** plus Stripe fees.

---

## 1. Vendor stack (decided)

| Need | Vendor | Why |
|---|---|---|
| Hosting, Postgres database, file storage | **Railway** (app + Postgres + Storage Buckets) | One bill, one dashboard. Buckets are S3-compatible, at $0.015/GB-month with free egress and free API operations ([Railway bucket billing](https://docs.railway.com/storage-buckets/billing)). |
| Login / auth | **Built in, family-aware** (no Clerk), using an open-source library such as Better Auth on our own Postgres | Saves a per-user fee, and our needs (households, guardians, minors) don't fit a generic auth product well. Design is in [auth-and-families.md](auth-and-families.md). |
| Payments, invoices, card readers | **Stripe** (Payments, Invoicing, Terminal) | Monthly electronic invoice, ACH, cards, front-desk readers. |
| Text messages | **Twilio** | Also handles sign-in codes sent by text. |
| Email (transactional + marketing) | **Resend** | Invoices, alerts, sign-in links, newsletters. Replaces today's emailers. |
| Product analytics | **PostHog** | Usage analytics, which Wissahickon doesn't have today. |
| Error monitoring | **Sentry** | Alerts when the app breaks. |
| Video | **LiveBarn** (existing) | Integration only; no new cost to RINQ. |
| Background checks | **USA Hockey / US Figure Skating (NCSI)** for registered coaches and volunteers. **Checkr** for everyone else. | See section 5. |
| Building the software | **Claude Code Max** | Development. |

---

## 2. Monthly running costs

| Item | Estimate / month | Basis |
|---|---|---|
| **Railway** (Pro plan; app + Postgres + bucket) | $20–40 | The Pro plan includes a usage credit, and a 400-member app is small. Storage: ~20 GB of waivers, documents and photos ≈ $0.30. |
| **Twilio SMS** | $35–60 | About 3,000 text segments a month (≈ 8 per person to ~350 phones: closures, schedule changes, sign-in codes), plus carrier fees, a phone number (~$1–2), and a 10DLC campaign fee (~$1.50–10/month depending on campaign type; a nonprofit charity campaign is $3) ([Twilio 10DLC pricing](https://support.twilio.com/hc/en-us/articles/1260803965530)). **Send sign-in codes as plain texts, not through Twilio Verify** (~$0.058 per code vs ~$0.0125). |
| **Resend: transactional** | $20 ($10 if the club qualifies for Resend's 50% nonprofit discount) | Pro plan (50,000 emails/month). The free tier caps sends at **100/day**, and invoice day alone sends ~200 emails. |
| **Resend: marketing** | $0 | Marketing is priced by contact count. Free covers up to 1,000 contacts (400 members + leads fits). Around 5,000 contacts it's ~$40/month ([Resend pricing](https://resend.com/docs/knowledge-base/what-is-resend-pricing)). |
| **PostHog** | $0 | The free tier covers this scale. Turn off or mask session replay, and keep personal data out of events. |
| **Uptime monitor + status page** | $0 | Better Stack or UptimeRobot free tier. |
| **Offsite database backup** | ~$1 | A nightly database dump (`pg_dump`) to Backblaze B2 or Cloudflare R2. Railway takes snapshots but has no documented point-in-time recovery. |
| **Sentry** | $0–26 | Free for one developer; Team plan if more people need access. |
| **Domain** | ~$2 | ~$15–20/year. |
| **Auth** | $0 | Self-hosted on our own Postgres. |
| **Claude Code Max** | $100–200 | Max 5x or 20x plan. |
| **Total** | **~$180–330** | |

---

## 3. Stripe fees (depends on money collected)

These are percentages, so they grow with revenue. Examples below are per **$10,000 collected**.

| Fee | Rate | Per $10,000 collected |
|---|---|---|
| **Stripe Invoicing** (charged on every paid invoice, on top of payment fees) | 0.4% (Starter) or 0.5% (Plus) ([Stripe Invoicing pricing](https://support.stripe.com/questions/stripe-invoicing-pricing)) | $40–50 |
| **ACH bank payment** | 0.8%, **capped at $5** per payment | ≤ $80, and less when invoices are large because of the cap |
| **Card payment, online** | ~2.9% + 30¢ | ~$290 + 30¢ per payment |
| **Card payment, in person** (Terminal) | ~2.7% + 5¢ | ~$270 |
| **Stripe Tax** (optional) | ~0.5% of taxed sales | Only on taxable items (food, some pro-shop items) |

**Biggest cost lever: get members to pay the monthly invoice by ACH.** A $1,000 Season Pass costs about **$5** to collect by ACH and about **$29** by card.

**Worked example:** about $250,000/year through Stripe (~$21,000/month):

| Payment mix | Invoicing (0.4%) | Payment fees | Total / month |
|---|---|---|---|
| All ACH | ~$83 | ~$170 | **~$250** |
| Half ACH, half card | ~$83 | ~$420 | **~$500** |
| All card | ~$83 | ~$670 | **~$750** |

*To decide:* the club can absorb card fees, add a card surcharge (allowed in Pennsylvania within card-network rules), or offer a small ACH discount.

---

## 4. One-time setup

| Item | Estimate | Notes |
|---|---|---|
| **Twilio 10DLC registration** | ~$60 | Brand registration $4.50 + standard vetting $41.50 + campaign vetting $15. Required before the club can send texts at volume. Approval takes days to weeks, so **start early**. The campaign must link to a **privacy policy** with specific SMS language (see [privacy policy draft](../legal/privacy-policy-draft.md)). |
| **Domain** | ~$15–20/yr | Also set up SPF, DKIM and DMARC records for Resend, so email doesn't land in spam. |
| **Legal review** | ~$1,000–3,000 | A lawyer reviews the privacy policy, terms of service and waivers. Rough range; ask the club's existing counsel. |

---

## 5. Background checks

| Who | How | Cost and who pays |
|---|---|---|
| **Hockey coaches, officials and volunteers (18+)** registered with USA Hockey | USA Hockey's required national screening program, run through its vendor, **NCSI**. It must be done before any contact with players under 18, and it is valid for two seasons ([USA Hockey background screening](https://www.usahockey.com/backgroundscreen); [FAQ](https://cdn4.sportngin.com/attachments/document/0704-2296855/USA_Hockey_FAQ_s_for_Registrants_March_2020__2_.pdf)) | ~$30 per screen, usually paid by the coach or volunteer |
| **Figure skating coaches (18+)** | US Figure Skating requires its own **NCSI** check; checks done for other organizations are not accepted ([USFS coach compliance](https://usfigureskating.org/support/coach/coach-compliance)) | Fee waived for some coach-insurance members; otherwise ~$30 |
| **Pennsylvania clearances (Act 153)** for covered employees and volunteers who work with minors | Likely required by state law: **PA child abuse clearance** ($13, free for volunteers), **PA State Police criminal check** ($22, free for volunteers), **FBI fingerprints** (~$26–28; volunteers who have lived in PA for 10 years may sign a waiver instead). Renewed every **60 months**. | ~$0–63 per person, paid by the club or the person. **Counsel to confirm which roles are covered.** |
| **Remaining gaps** (anyone without a federation check who needs a national search) | **Checkr** | Roughly $30–80 per check, likely only a few per year |

**What RINQ does:** RINQ *records and tracks* clearances. It doesn't run checks itself. It stores the status, provider and expiry date per Person, blocks anyone with an expired clearance from roles involving minors, and sends renewal reminders. Checkr has an API, so its checks can be started from RINQ later.

*To verify:* is USA Hockey's screening currently valid for 2 seasons, and is US Figure Skating's check annual or every two years? The federations' own documents disagree.

---

## 6. Tax status: 501(c)(3) (confirmed 2026-12-12)

The club is a **501(c)(3)**, so it should apply for these nonprofit discounts: Resend 50%, Google Workspace for Nonprofits, TechSoup software offers, charity SMS campaign rates. Donations to the club are tax-deductible, so donation receipts belong in the model (Sponsor / Donor). **Stripe's nonprofit rate almost certainly doesn't apply**, because it requires about 80% of volume to be tax-deductible donations, and membership dues don't count. Full comparison of alternatives is in [vendor-options.md](vendor-options.md).

## 7. Not included (check separately)

- **Cyber-liability insurance:** ask the club's insurer whether it covers member and minors' data held in RINQ.
- **Accounting and payroll** (QuickBooks, Gusto, etc.): only if the club doesn't already have them.
- **Anthropic API:** only if RINQ adds in-app AI features. That is billed separately from Claude Code Max.
- **Staff time** for setup, data migration and training.
