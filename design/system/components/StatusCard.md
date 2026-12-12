# StatusCard

The basic container: a white `surface-card` on the grey ground, `radius-md` (12px) corners, no border in Rink Light (`card-border`), `space-5` (24px) padding and no shadow at rest. Add `rq-card--link` to a card that opens something: it lifts with `shadow-raised` on hover. The head row holds a `heading-2` title and an optional badge. Readings below are `rq-kv` rows: a muted label on the left and a monospace value on the right.

- `rq-card--attention`: warn tint with a `warn-ink` border, for something a person must act on. Use one or two per page at most.
- `rq-card--selected`: a 2px `aurora-ink` border, for a chosen option (for example, the program being registered).
- `rq-card--locked`: dashed border on `surface-sunken`, for something unavailable. Always say why ("Sam is 8. This team is for ages 9–10.").
- `rq-kv--warn` / `rq-kv--bad` colour a reading that is out of range. Put the words in the value too ("38 psi · low").
