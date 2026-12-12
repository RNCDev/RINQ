# Ring

How full something is, in a small circle: sign-ups toward a session's minimum, spots taken in a clinic. The fill is `aurora-ink` on a `surface-track` track, with the count in mono in the middle, and words beside it ("7 more to confirm").

- Markup: `<span class="rq-ring-wrap"><span class="rq-ring" style="--value: 30"></span><span class="rq-ring__count">3/10</span></span>`, where `--value` is 0–100.
- Give the wrapper `role="img"` and an `aria-label` that says it in words ("3 of 10 signed up").
- Use a Meter instead when there's room for a bar and a scale.
