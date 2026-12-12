# ScheduleEvent

One block on the rink schedule: a program tint with a 1px border and text in that program's `-ink` colour, a 600-weight title and a monospace time.

- There are 6 program colours (`blue`, `violet`, `teal`, `orange`, `pink`, `slate`). Each club assigns them to its programs. They don't mean status.
- `rq-event--tentative`: dashed border on `surface-card`, for a session that isn't confirmed yet (for example, a mixed skate with no host).
- Position blocks absolutely in a day column. Leave a 2px gap between blocks so the resurfacing buffer shows.
