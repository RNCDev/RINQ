# Badge

A short status beside a title or in a table cell, shown as a dot plus one or two words. The colour is never the only signal: the words carry the meaning.

| Tone | Means | Tokens |
|---|---|---|
| `rq-badge--ok` | normal, paid, confirmed, in range | `ok-ink` on `ok-tint` |
| `rq-badge--info` | scheduled, in progress, informational | `info-ink` on `info-tint` |
| `rq-badge--warn` | due, needs a host, waiting, near a limit | `warn-ink` on `warn-tint` |
| `rq-badge--bad` | urgent, blocked, overdue, failed | `bad-ink` on `bad-tint` |
| (none) | neutral: draft, archived | `ink-muted` on `surface-sunken` |

Aurora green is **not** a status colour. It means "act here" (the primary button, the active tab), so keep it out of badges.
