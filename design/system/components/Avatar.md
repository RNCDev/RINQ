# Avatar

A circle with someone's initials on a program tint. Each person in a household keeps one colour everywhere they appear: their avatar, chip and lane. Adults default to slate; give each child the tint of their main program.

- Classes: `rq-avatar` (36px), `rq-avatar--sm` (24px), and a colour: `--blue`, `--violet`, `--teal`, `--orange`, `--pink` (default slate).
- Stack a household in the app bar or a card with `rq-avatars`; each avatar gets a 2px ring in the surface colour behind it (set `--avatar-ring` on the stack when that isn't `surface-card`, for example `--surface-nav` in the app bar).
- Initials are decoration next to a visible name. Alone, give the avatar an `aria-label` with the full name.
