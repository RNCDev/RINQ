# Button

Square, 44px tall buttons in three weights. **Primary** (`aurora` fill, `on-aurora` text) appears **at most once per view**, for the thing the page is for. **Secondary** is the default: `surface-card` with a `line-strong` border. **Quiet** is a text button in `link` colour, for "See all" and inline actions.

- Classes: `rq-btn`, plus `rq-btn--primary`, `rq-btn--quiet` and `rq-btn--sm` (36px, dense toolbars and table rows only).
- Label: verb first, sentence case. Write "Log a reading", not "Submit".
- Focus: a 2px `focus-ring` outline, offset 2px.
- No icons-only buttons without an `aria-label`. No rounded corners, no shadows.
