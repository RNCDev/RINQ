# RINQ design system

RINQ is rink software for operators and members: scheduling, registration, house accounts, the shop and facility operations, starting with a members' club that runs one sheet of ice. This system makes those screens look like **one calm, precise tool**, with colour that only appears when something needs attention or action.

It comes from the "Rink Light" direction, a mix of three references: **Swiss minimalism** for the structure (grid, hairlines, restraint), **an editorial type pairing** for the fonts (light Space Grotesk headings, Inter text, JetBrains Mono labels), and **an aurora palette** for colour (midnight, aurora green, ice cyan, violet). In December 2026 it was softened (board C, "Family lanes", of the RINQ refresh canvas), then moved to the **Timeline** direction: a white page, hairline-bordered cards, squared-off 8px controls, ink primary buttons, the day drawn on a clock with a red `now` line, and long pages split into sub-tabs instead of an endless scroll.

There are two themes: **Rink Light** (`light`, the default) and **Rink Night** (`night`, for the front desk, plant room and evening use). Both use the same tokens.

## Principles

1. **Structure, softly.** Layout comes from a grid and whitespace: cards with 12px corners and a `card-border` hairline sit on a white page, and hairlines (`line`) divide things inside a card. Controls use `radius-control` (8px). No gradients; depth has three levels and each means something: surfaces **rest** on a hairline and a 1px contact shadow; the one object a page is about is **raised**; menus, sheets and dialogs **float** as overlays. Shadows are tinted navy, never a grey blur under every card.
2. **Motion answers an action.** A tab indicator slides, a floor swaps, a panel settles in, a button presses down. Nothing moves on its own. Use `ease-settle` and `dur-fast` / `dur-base` / `dur-slow`; under reduced motion everything is instant.
3. **Colour is a signal.** The page is ink on white cards. The primary button is `ink`; the active tab is an ink underline. `now` marks the current time on a timeline. Status colours (`ok`, `info`, `warn`, `bad`) mean state. Program colours (`prog-*`) only identify programs on the schedule. Never use colour as decoration.
4. **Numbers are first-class.** Readings, IDs, times and money in tables use JetBrains Mono with tabular figures, so columns line up and a glance is enough.
5. **Explain every rule.** When something is blocked (eligibility, a charging pause, a full session), say why in plain words next to it.
6. **Room to breathe.** Use 24px card padding, 32px page gutters and 48px between sections. When in doubt, add space rather than lines.

## Voice

- Plain and specific. Write "Cancels Mon 6:00 pm unless someone volunteers to host.", not "Action required!"
- Sentence case everywhere except mono labels, which are UPPERCASE.
- Times: `7:00 pm`, `Wed 7:00 pm`, `Dec 14 – 20`. Money: `$312.50`. Readings: `16.8 °F`, `38 psi`.
- Lead with the verb: "Log a reading", "Pay now", "I'll host this skate".
- No exclamation marks, no emoji, no hype words.

## Colour

| Role | Tokens | Rule |
|---|---|---|
| Ground and surfaces | `surface-page`, `surface-card`, `surface-sunken`, `surface-track`, `surface-today`, `card-border` | Grey ground, white cards. In Rink Light cards have no border (`card-border` is transparent); in Rink Night they get a hairline. `surface-track` is for control and meter tracks; `surface-today` marks today on a schedule. |
| App bar | `surface-page`, `ink`, `ink-muted` | Light, with a hairline under it. `surface-nav` is kept for the night welcome page. |
| Text | `ink`, `ink-muted`, `link` | `ink-muted` passes 4.5:1 on every surface in both themes. |
| Action | `aurora` + `on-aurora` | **One primary button per view.** Aurora is never text on a light surface. |
| Graphic green on light | `aurora-ink` | Meter fills, selected-card border, active tab underline on light surfaces. |
| Status | `ok-*`, `info-*`, `warn-*`, `bad-*` | Always paired with words. Aurora is not a status colour. |
| Programs and people | `prog-{blue,violet,teal,orange,pink,slate}-{tint,ink}` | Identify programs on the schedule, and people (avatars) in a household. No meaning beyond identity. |
| Decorative | `ice`, `violet` | Chart series only. |

## Type

- **Display:** Space Grotesk 400 (500 for `heading-3`), with letter-spacing tightened to -0.02em. Styles: `display-xl`, `display-lg`, `heading-1`, `heading-2`, `heading-3`. Use at most one `display-*` per page.
- **Text:** Inter. `body` is 14/22. `body-strong` (600) is the only bold weight. Use `small` for context lines.
- **Mono:** JetBrains Mono. `label` is 12px, UPPERCASE and tracked 0.08em, for eyebrows and table headers. Use `reading` and `reading-lg` for values.
- **Fonts are Google-hosted.** Load them with: `<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">`

## Space, shape and depth

- **Spacing scale (px):** 4, 8, 12, 16, **24**, **32**, **48**, 64, 96 (`space-1` to `space-9`). Card padding and grid gaps are `space-5`. Page gutters and the gap between a main column and its aside are `space-6`. Use `space-7` between sections.
- **Corners:** `radius-md` (12px) for cards, panels, table wraps and insight cards; `radius-sm` (8px) for things inside cards (schedule events, inputs, menus); `radius-control` (8px) for buttons, inputs, segmented controls and chips; `radius-pill` for badges and meters; `radius-dot` for status dots, avatars and icon chips. `radius-none` stays for the app bar, full-bleed bands and tables inside a card.
- **Depth:** nearly flat. Cards rest without a shadow. `shadow-raised` lifts the selected segment of a segmented control and a clickable card on hover. `shadow-overlay` is for menus, popovers, dialogs and toasts.
- **Sizes:** controls are 44px (`control-h`), dense toolbar controls 36px (`control-h-sm`), the app bar 64px (`nav-h`), content max 1440px and the aside 360px. Avatars are 36px (`avatar`) or 24px in chips and stacks (`avatar-sm`); a lanes view's person column is 200px (`lane-label-w`).

## Layout (desktop)

- App bar, then the page: `content-max` wide, `space-6` gutters, `space-8` above the title.
- The page head has a `label` eyebrow or status line, a `display-lg` title, and the actions on the right (at most one primary).
- Use a main column plus a 360px aside for "Needs attention", projects, contacts and compliance. On narrow screens the aside stacks under the main column.
- Use a grid of status cards with `space-5` gaps for at-a-glance readings.
- Open a page with one or two **insight** cards when something is timely ("Tonight · in 3 h 05 min", "One trip covers both kids"). Leave them out when nothing is.
- Switch views with a **segmented control** in the page head; step through weeks with round prev/next buttons around a pill "This week".
- Show a household's or a team's week as **lanes**: one row per person, one column per day, today tinted.

## Iconography

Inline stroke icons on a 24px grid with 2px strokes and round caps, coloured with `currentColor`. Use Lucide-style shapes. Don't use emoji or filled pictogram sets. Icon-only buttons need an `aria-label`.

## Accessibility

- Text meets 4.5:1 in both themes, including 12px mono labels. Control borders (`line-strong`) and graphic fills (`aurora-ink`) meet 3:1.
- Keyboard focus is a 2px `focus-ring` outline, offset 2px.
- Status is never colour alone: every badge has words and every out-of-range reading says "low" or "high".
- Use real `<button>`, `<a href>`, `<label>` and `<table>` elements.

## Components

The components are plain CSS in `components.css` (classes prefixed `rq-`) that read the tokens in `tokens.css`. There is no JavaScript bundle. They are: **Button, Badge, StatusCard, AppBar, Field, Table, Tabs, SegmentedControl, Chip, Avatar, Insight, Meter, Ring, ScheduleEvent, Lanes, Menu**. Each has guidelines in `components/<Name>.md`.
