# Button

Pill-shaped (`radius-pill`), 44px tall buttons in three weights. **Primary** (`aurora` fill, `on-aurora` text) appears **at most once per view**, for the thing the page is for. **Secondary** is the default: `surface-card` with a `line-strong` border. **Quiet** is a text button in `link` colour, for "See all" and inline actions. **Danger** (`bad-ink` fill, white text) is only for an action that cancels, refunds or deletes, and only on the confirming press; the press that starts it is **danger outline** (`bad-ink` border and text). Never make a destructive action primary.

- Classes: `rq-btn`, plus `rq-btn--primary`, `rq-btn--quiet`, `rq-btn--danger`, `rq-btn--danger-outline`, `rq-btn--sm` (36px, dense toolbars and table rows only) and `rq-btn--round` (a 44px circle for prev / next arrows; give it an `aria-label`).
- Label: verb first, sentence case. Write "Log a reading", not "Submit".
- Focus: a 2px `focus-ring` outline, offset 2px.
- No icons-only buttons without an `aria-label`. No square corners. Buttons sit on a 1px contact shadow and press down 1px (`shadow-press`) when clicked, in `dur-fast`; primary and danger carry a faint top highlight. No hover lift: that is for cards.
