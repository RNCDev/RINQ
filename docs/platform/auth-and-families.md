# RINQ Auth Model: Simple Sign-in, Built Around Families

*Draft v0.1, 2026-12-11. This replaces Clerk with a simpler, self-hosted auth model designed for households, guardians and minors. It builds on Person, Household and Role Assignment in [02-generalized-model.md](../Wissahickon%20Rink%20modeling/02-generalized-model.md).*

---

## Principles

1. **Auth answers only "who is this?"** Everything else (what they can see, which household they pay for, which roles they hold) comes from RINQ's own data: Person, Household, Guardianship, Role Assignment. No permissions live in the auth layer.
2. **A login is not a person.** Every human is a **Person**, but only some Persons have a **Login**. A 7-year-old on the Mites team is a full Person with registrations, waivers and a schedule, but no login. A guardian acts on the child's behalf.
3. **No passwords.** Members sign in with a one-time email link or code, a text code, or a passkey. That means no password resets, no leaked passwords, and no "forgot password" calls to the front desk.
4. **One login per human, many hats.** The multi-hat member (member + employee + board + skater + parent) signs in once and sees everything (see 02, section 2).
5. **Self-hosted, on our Postgres.** Use an open-source auth library (recommended: **Better Auth**, a TypeScript library with magic-link, email OTP, passkey and phone-OTP plugins). This means no per-user fees and no vendor holding minors' data.

---

## Objects

| Object | What it is | Key fields |
|---|---|---|
| **Person** | Every human the club knows about (already in the model) | name, DOB, contact info, `has_login` |
| **Login Identity** | One way a Person can prove who they are. A Person can have several. | person, type (email / phone / passkey), value, verified_at, is_primary |
| **Session** | A signed-in device | person, device, created, last_seen, expires, `acting_as` (see below) |
| **Household** | A billing and family unit (many-to-many with Person) | name, house account, primary account holder |
| **Household Member** | A Person's place in a Household | household, person, relationship (adult / dependent), can_charge, charge_limit, billing_share % |
| **Guardianship** | A specific adult's authority over a specific minor | guardian, minor, permissions (manage registrations, sign waivers, see medical, receive messages, pick up), verified_by, verified_at |
| **Role Assignment** | Staff, board, coach, volunteer and other hats (from 02) | person, role type, scope, start/end |

Guardianship is **separate from Household** on purpose. Divorced parents in two households can both be guardians of the same child, and a grandparent can be allowed to pick up a child without being able to see their medical info.

---

## Who gets a login

| Age | Login? | What they can do |
|---|---|---|
| **Under 13** | **No login.** A profile managed by guardians only | Nothing directly. Guardians register them, sign waivers, view their schedule and messages. This keeps RINQ clear of collecting data *from* children under 13 (COPPA). |
| **13–17** | **Optional, limited login** created by a guardian | See own schedule, team channels in the Club Hub, check in. **Can't** pay, sign waivers, change medical info, or receive marketing. Guardians keep full visibility. |
| **18+** | Own full login | At 18, RINQ **automatically invites** the person to claim their login. Guardianship ends (guardians are told). Household billing can continue if the family wants it. |

The age cut-offs are settings per club, with defaults as shown.

---

## Sign-in methods

| Method | Default? | Notes |
|---|---|---|
| **Email link or 6-digit code** | ✅ Default | Sent via Resend. Works on any device. |
| **Passkey** (Face ID / fingerprint) | ✅ Offered after first sign-in | Fastest on phones. Stored per device. |
| **Text code** | ✅ For people who prefer phone | Sent via Twilio, reusing the same SMS setup. |
| Password | ❌ | Not offered. |
| Google / Apple sign-in | Later, optional | Easy to add with the same library if members ask. |

**Session length:** long-lived on personal phones (about 90 days, renewed with use), short on shared or unknown devices.

---

## Key flows

**1. New family (after membership approval).** The approved applicant gets an invite and signs in by email link. They add household members: a spouse is *invited* (gets their own login); children are *added as profiles* (no login). Guardianship is created automatically for the adults who add each child, and can be adjusted later.

**2. Second parent in another household.** Parent A invites Parent B as a guardian of Sam. B accepts with their own email. Sam can now appear in both households, with billing shares set per household (e.g. 50/50). Each parent sees Sam's schedule, and each sees only their own household's bill.

**3. Acting for a child.** A guardian taps the child's name to **"view as Sam"**. The screen shows Sam's schedule, registrations and messages, and anything done there is logged as *"Alex, acting for Sam."* There is no separate login and no shared credentials.

**4. Staff and board tools.** The same login. Staff tools appear only if the Person has an active Role Assignment, with an **"Acting as: Front Desk / Board"** switcher. Sensitive actions (refunds, viewing medical info, changing permissions) ask the person to re-confirm their identity with a passkey or fresh code.

**5. Front desk and kiosk.** The front-desk device is signed in as **staff**, never as a member. Members check in by **QR code** from their phone, or staff look them up. Members never type an email into a shared device.

**6. Shared family email.** Many families share one email address. Each email or phone number can belong to **only one login**, so the second parent uses their own email or a phone number. Household *notifications* can still go to a shared address.

**7. Lost access.** The member can recover through another verified identity (phone if email is lost, or the reverse). Failing that, **staff re-verify them in person at the front desk** (photo ID), which is easy for a members' club, and re-link a new email. The recovery is recorded in the audit log.

**8. Turning 18.** On their birthday, RINQ invites the person to claim their own login. Guardianships end, and guardians are told. Household membership and billing stay unless someone changes them.

**9. Leaving the club.** Logins are deactivated, not deleted, so history, invoices and the audit trail stay intact. Personal data is deleted on the retention schedule in the [privacy policy](../legal/privacy-policy-draft.md).

---

## Security basics

- Sign-in codes expire in about 10 minutes and are rate-limited per email, per phone and per IP address.
- Session cookies are HTTP-only and secure; sessions can be revoked from "My devices".
- Every sign-in, recovery, guardianship change, role change and "acting as" action is written to the audit log.
- Staff with access to money or medical data must use a passkey (phishing-resistant).
- Data on minors is visible only to their guardians and to staff whose role needs it.

---

## Why not Clerk (or similar hosted auth)

- **Per-user pricing** applies to every member, guardian and teen login.
- Hosted auth models **users and organizations**, not **households, guardians and minors without logins**. We would end up building the family layer ourselves anyway, on top of someone else's user table.
- Keeping identity on our own Postgres keeps minors' data with **one fewer vendor**, which simplifies the privacy policy.

**Trade-off:** we own security-sensitive code. That risk is reduced by using a well-maintained library (Better Auth) rather than writing auth from scratch, by not having passwords at all, and by keeping the security basics above.

---

## Open questions

- Teen logins (13–17): on by default, or turned on by a guardian?
- Should the club be able to require passkeys for **all** staff, or only those with access to money or medical data?
- Pick-up authorization (who may collect a child after a session): is this needed at the rink?
