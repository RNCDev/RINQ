# Waivers and medical forms: design

## Why

The board is weighing whether RINQ should replace WSConnect, TeamSnap and wissskating.com. Paperwork is part of that case. A parent should be able to sign the club's forms for each child and keep the child's medical and emergency details current. The people who need to see that information can see it, and nobody else can. Board members try the demo on their own, so the flow has to explain itself.

## Goals

- Members sign the club's documents in RINQ: a liability waiver, a code of conduct, a photo release, and a medical and emergency form. Guardians sign for children.
- An unsigned form **never blocks registering**. Instead the gap shows on the ice side:
  - the coach's roster flags the player;
  - the team manager's Home says how many players still owe forms;
  - the parent's Home says what to sign.
- The guardian chooses, for each child, whether the child's coaches see medical details. Emergency contacts are always visible to the child's coaches.
- Board admins edit a document's text and publish a new version. Every publish, every change to the sharing choice, and every look at medical details by someone other than the member or their guardian goes in the change log.

## Non-goals

- A form builder. Questions are fixed; only the document text changes.
- PDF uploads, e-signature vendor integration, or a legal-grade signature audit trail. A signature here is a typed full name, a checkbox, a time and the version signed.
- Incident and injury reports, concussion return-to-play, and USA Hockey or US Figure Skating membership checks. Coach clearances belong to the coach compliance project.
- Automatic deletion of records under the privacy policy's retention periods.
- Blocking registration, check-in or ice time.

## Anti-goals

These would make the work a failure even if everything technically works.

- **Sample text passed off as the club's.** Every document carries a visible "Sample text, not the club's waiver. Counsel writes the real one." line.
- **Made-up medical details about a real person.** The demo seeds no medical details, no conditions and no emergency contacts for anyone. The data is real TeamSnap people.
- **Medical details reaching anyone the rules below don't allow,** including through a forged id in a URL or form.

## Approaches considered

1. **Fixed forms (chosen).** The club publishes versions of four set documents, each signature is tied to a version and a season, and the medical form has set fields. This is the smallest build, the easiest for the board to follow, and it makes the roster flags and the sharing switch simple. Coach compliance can reuse the "signed version X this season" pattern.
2. **A form builder.** Admins write any form with any questions, and answers are stored as entered. This is flexible, but about twice the work, and free-form medical answers are harder to keep private and to delete.
3. **Signed PDF uploads.** This is closest to how many clubs work now, but shows the board nothing new, and a coach can't read status at a glance.

## Decisions (made with the user)

- **An unsigned waiver blocks nothing.** Registration stays open, and the gap is flagged on the roster and on Home.
- **The guardian chooses** for each child whether coaches see medical details. The default is **not shared**. Emergency contacts are always visible to the child's coaches, as the privacy draft says.
- **Fixed forms** (approach 1).

## Design

### Documents and versions

There are four documents per club, identified by a fixed `kind`:

| kind | Title | Counts toward "forms done" | What signing means |
|---|---|---|---|
| `waiver` | Liability waiver | yes | Agree, for the season |
| `conduct` | Code of conduct | yes | Agree, for the season |
| `medical` | Medical and emergency form | yes | The details were reviewed and are current, for the season |
| `photo` | Photo release | no | A yes or no choice, which can be changed at any time |

- A version has a number, a body of plain text (paragraphs), a publish time and who published it.
- The latest published version is current.
- When publishing, the admin chooses **"Ask everyone to sign again"**:
  - If it's checked, signatures on older versions stop counting for the season.
  - If it's unchecked, the change is a correction and earlier signatures still count.

### Signatures

A signature row holds:
- the subject (the person the form is about) and the signer (that person, or a guardian);
- the version;
- the season (the club season that contains today's date);
- the time signed and the typed full name;
- for `photo`, the choice (yes or no).

Signing again adds a row; the latest row for (subject, document, season) is the one that counts.

When several are missing, the roster shows the first of: Waiver needed, Code of conduct needed, Medical not reviewed. The roster badge and the manager's Home count players who still owe forms ("3 players on Senior OT still owe forms"). *(Builder-check call.)*

When several documents are missing, the roster shows the first of these: Waiver needed, Code of conduct needed, Medical not reviewed. The roster badge and the manager's Home count players who still owe any form, for example "3 players on Senior OT still owe forms". *(Builder-check call.)*

A required document is **done** for a person this season when they have a signature for the current season on:
- the current version, or
- an earlier version, if no later version asked everyone to sign again.

There are two statuses:
- **"Forms done":** all three required documents are done.
- **"Waiver needed":** the waiver specifically isn't done. It's the flag coaches care about most.

If no season contains today, nobody can sign, and the pages say "No season is open". The seed has one season, 2026–27.

### Who is asked

- **Required of:** anyone on an active roster (a team, program or level membership that hasn't ended). These are the people the club counts and lists. Anyone else may sign but is never flagged or counted. *(Builder-check call: asking every adult, including guardians who don't skate, would make the club numbers look badly incomplete.)*
- **Minor,** everywhere in this feature, uses the rule the code already uses: anyone with a guardianship that hasn't ended, or a date of birth under 18. *(Builder-check call: 300 of 522 rostered players have no date of birth, and the import already gives youth players guardians.)*

### Who signs

- **An adult** (anyone who isn't a minor by the rule above) signs for themselves.
- **A minor's forms** are signed by any guardian whose guardianship hasn't ended and who has "can sign waivers".
- **A teen with a login** can see their forms' status but can't sign or edit.
- Anyone else gets "not found", including someone posting a forged person id.

### Medical and emergency details

There is one record per person:
- allergies, conditions, medications, doctor's name and phone;
- **share with coaches** (true or false, default false);
- the last update time and who made it.

There are up to three emergency contacts, each with a name, relationship and phone.

**Who may edit:**
- the person (if an adult);
- a minor's guardians who have "can see medical" and whose guardianship hasn't ended.

Saving the medical form also signs the `medical` document for the season, so a single "These details are current" step does both.

**Who sees what:**

| Who | Medical details | Emergency contacts |
|---|---|---|
| The person (adult) and guardians with "can see medical" | yes | yes |
| Holders of the new **See medical details** permission (`medical.view`, club-wide only) | yes, logged | yes |
| Coaches and managers (team.manage held **on** a group the player is rostered under, or its parent; holding it club-wide does not count) | only if shared, logged | yes |
| Everyone else | no | no |

Holding `team.manage` club-wide does not count as being the child's coach. Those holders see every roster today, and on it they see the Forms column and the medical marker, but not contacts or details unless they also hold `medical.view`. *(Builder-check call: the strict reading keeps this a privacy boundary.)*

- **"Logged"** means each page view of another person's medical details writes a `medical.view` change-log row. The log names the person viewed; this is internal, and it's what lets the board see who looked.
- **Changes to the sharing choice** are logged too (`medical.share`).
- **The roster shows a marker rather than details:** "Medical notes" when details are on file and shared (the coach opens them), or "On file · ask the office" when they aren't shared.

### Permissions (new, club-wide only)

- `forms.manage`, "Manage forms": edit document text, publish versions, and see signing status across the club.
- `medical.view`, "See medical details": read anyone's medical details and emergency contacts. Every read is logged.
- **Defaults:** Club admin gets both. No other default role gets either, because the privacy draft says only roles that need it. Board admins can grant them on Club › Roles.
- The migration adds them to unedited Club admin roles, the same way the messaging migration did.

### Screens

- **Account › Forms.** For you and each child you're a guardian of, the season's status, with one action per document:
  - read and sign, using a typed name and an "I'm signing as Sam's guardian" line;
  - the photo release yes or no;
  - the medical and emergency form, with its share-with-coaches switch.
- **Teams roster.** A new Forms column shows one of:
  - "✓ Done";
  - "Waiver needed";
  - "Medical not reviewed";
  - "Code of conduct needed".

  Next to it is the medical marker. A badge in the section head shows a count like "3 need a waiver". Emergency contacts open from the player's row.
- **Home.**
  - Parent or adult member: "Sign the waiver for Sam" or "Your forms for 2026–27", until done.
  - Manager or coach: "3 players on Senior OT still owe forms".
- **Club › Forms** (`forms.manage`):
  - the four documents with their current version and the club-wide count done this season;
  - edit and publish a new version;
  - a list of who still owes forms, by team.
- **Staff medical lookup** (`medical.view`): reached from the Club people search, it shows one person's medical record and contacts, and each view is logged.
- **Club › Changes.** It reads these events as sentences: published version 2 of "Liability waiver" (asked everyone to sign again); looked at Sam B.'s medical details; changed sharing for Sam B.

### Demo

- **Version 1** of each document is seeded with plain sample text and the "Sample text" line.
- **Signatures:**
  - About 85% of rostered players get a demo signature for the season on the waiver, the conduct and the medical review, marked as demo data, so roster flags are the exception.
  - A seeded medical review carries no details, so the roster shows "No medical notes". *(Builder-check call: without seeded reviews almost every player would be flagged.)*
  - Nothing is seeded for the personas or their households, so the parent and the manager each see what to sign.
- **No medical details or emergency contacts** are seeded (anti-goal).
- **Reset the demo** deletes every signature, medical record and emergency contact, restores the documents to version 1, and then seeds again.

## Left to the builder

- Table and column names, and how status is computed (a view or a query helper).
- Exact copy, apart from the "Sample text" line and the statuses above.
- Page layout, following the existing Account, Teams and Club pages.
- How the demo picks which players are left unsigned. It must be stable across resets.
