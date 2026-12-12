# Lanes

A week with one row per person (or per team) and one column per day. It answers "who is where, when" for a household at a glance, and makes clashes and car-pool chances visible. The first column holds an avatar, the name and one context line (team, "you manage"); the header row holds the days. Today's column is tinted `surface-today`, with its label in `ok-ink`.

- Classes: `rq-lanes` on the card; `rq-lanes__row` for each row (plus `--head` for the day row); `rq-lanes__who` for the person cell; `rq-lanes__day` (plus `--today`) for day headers; `rq-lanes__cell` (plus `--today`) for each day of a row, holding `rq-event`s.
- Inside a lane, events can drop the person's name (the row says who) and keep the time, the title and one status line.
- An optional last row in `rq-label` style totals ice per day.
- Below 900px wide, switch to a list grouped by day; seven columns get too narrow.
