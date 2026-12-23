# Operations demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A clickable HTML story for Lisa Abramowitz and Jon Buehler that makes the operational case for moving WSC onto RINQ (and RINQ + Claude).

**Architecture:** Static folder `design/operations-demo/`, with no build step. `index.html` holds every scene as a `<section data-scene>`, with three `<div data-view="today|rinq|claude">` panels. `demo.js` is a small state machine: scene index and view, mirrored to the URL hash `#<scene>/<view>`. Choosing a view adds `.play` to the panel. CSS staggers children with `transition-delay: calc(var(--i) * 140ms)`. `check.js` is a Playwright snippet that walks every scene and view.

**Tech Stack:** HTML, CSS, vanilla JS. RINQ design tokens (copied into `demo.css`, because published artifacts can't reach `../system`). Google Fonts.

**Spec:** `docs/superpowers/specs/2026-12-22-operations-demo-design.md`

## Global Constraints

- Plain HTML, CSS and JS. Opens from `file://` and works as a published artifact. Relative paths only.
- Voice: sentence case, no exclamation marks, no emoji, no hype. Times look like `12:30 – 2:30 pm` and money like `$8`.
- Colour is for status only. Use the Timeline look: white, hairlines, 8 px controls, Space Grotesk and Inter.
- Each RINQ or Claude item carries its own marker: `In RINQ today` (ok colour) or `Planned` (warn colour), following the spec's lists.
- Members and families are invented. Staff names come from the Contact page. Real sessions and prices come from `lib/club.ts`.
- Motion only after a click. Under `prefers-reduced-motion`, everything appears at once.
- Frame problems as limits of the tools, never of the people.

## Review Focus

- A deep link such as `#3/claude` must open that scene and view. A bad hash falls back to the cover.
- Keyboard use: ← and → change scenes, 1, 2 and 3 pick a view, and focus is visible.
- Reopening a view replays its animation from the start. It must not stick half-played.
- A laptop at 1280 px fits a scene without horizontal scroll. A phone at 390 px stacks the columns.
- All images load, with a total of `img/` under 3 MB.

`check.js` asserts each of these.

---

### Task 1: Shell, engine, cover, close, and the check script

**Files:** Create `design/operations-demo/index.html`, `demo.css`, `demo.js`, `check.js`.

- [ ] Write `check.js` (Playwright `async (page) => {...}`, run through the MCP `browser_run_code_unsafe` with `filename`). For every `[data-scene]` index `n` and view `v`, it opens `#n/v` and asserts:
  - exactly one visible scene
  - the active tab equals `v`
  - no console errors
  - every `img` has `naturalWidth > 0`
  - `#9/zzz` shows scene 0
  - ArrowRight moves from 0 to 1
  - at 1280 px, `scrollWidth <= innerWidth`
  - every `.marker` text is one of the two allowed values

  It returns failures as an array.
- [ ] Build the engine in `demo.js`:
  - `go(scene:number, view:'today'|'rinq'|'claude')`, the hash sync, and keys.
  - `replay(panel)` removes `.play`, forces a reflow and adds it again.
  - Build the progress rail and its scene titles from the `data-title` attributes.
- [ ] Cover (scene 0): six tool tiles that merge into one RINQ tile on "Start". The close (scene 6) has the tally table and the greyed cost panel with a `$ —` placeholder for each tool. Neither needs view tabs (`data-views="none"`).
- [ ] Run `check.js` and expect `[]`. Then commit.

### Task 2: Screenshot crops

- [ ] Use `sips` to crop from `docs/research/current-site/` into `design/operations-demo/img/`:
  - `hero-desktop.png`, the "fewer than five" crop from 01
  - `hero-phone.png`, the "fewer than ten" crop from 11
  - `holiday-flyers.png`, from 13
  - `schedules-typo.png`, the "Pubic Skating" crop from 04
  - `quickstart.png`, the three PDFs, from 06
  - `paywsc.png`, the form and its warning, from 08
  - `practice-pdf.png`, from 10
  - the WSC logo
- [ ] Check that `img/` totals under 3 MB. Commit.

### Task 3: Scenes 1 and 2

- [ ] **Scene 1.**
  - **Today:** a nine-step checklist (spec list), each step with its tool chip. The evidence row shows the flyers, the hero five-vs-ten pair and the typo.
  - **RINQ:** a form prefilled with Dec 26 – 31, 12:30 – 2:30 pm, $8, $4 rental, capacity 200. "Publish" triggers a fan-out to five cards: public calendar, news, tickets and member Home (In RINQ today); email and text, and club feed plus Facebook (Planned, apart from the club feed being In RINQ today). The editor itself is marked Planned.
  - **Claude:** a chat with Lisa's sentence and a draft card. "Approve" plays the same fan-out.
- [ ] **Scene 2.**
  - **Today:** a click path (Home → Members → Schedules → PDF) plus the three QuickStart PDFs. Team beat: a TeamSnap message plus a re-uploaded practice PDF.
  - **RINQ:** the Garcia family's week on a timeline with a red now-line. Coach Wally moves U12 Tuesday to 6:15 and it updates, with RSVP.
  - **Claude:** "When is Maya's next practice and is the rink open Dec 31?"
- [ ] Run `check.js` and expect `[]`. Commit.

### Task 4: Scenes 3 and 4

- [ ] **Scene 3.**
  - **Today:** three payment tiles with their real warning text.
  - **RINQ:** a house account and December invoice (In RINQ today), and Pay by card or ACH (Planned).
  - **Claude:** Jon asks "Who's past 60 days?" and gets 3 invented names with drafted reminders to approve.
- [ ] **Scene 4.**
  - **Today:** POS sale → month-end export → Jon retypes into QuickBooks → reconcile.
  - **RINQ:** tickets and accounts flow into the November journal file (In RINQ today), and pro shop and food at the desk (Planned). Copy: "Tickets work today. The pro shop and food come next, into the same file."
  - **Claude:** "Get November ready for QuickBooks."
- [ ] Run `check.js` and expect `[]`. Commit.

### Task 5: Scene 5 (multi-player) and polish

- [ ] **Today:** a funnel diagram. Requests from Lisa, Wally, Xavier and board members go by email to the one person who can edit each tool.
- [ ] **RINQ:** roles decide who can do what (In RINQ today), with an audit list.
- [ ] **Claude:** four chat lanes played in parallel inside the "Claude · Project: WSC Operations" frame (Planned):
  - Wally's price change routes to Jon.
  - Jon's approval queue (3) with Approve.
  - An audit line per action.
  - A light member-assistant strip.
- [ ] Check at 390 px. Run `check.js`, expect `[]`, then screenshot every scene. Commit.
