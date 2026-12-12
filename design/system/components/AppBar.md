# AppBar

The top bar on every screen: 64px of `surface-nav` (midnight in both themes) with the 2px aurora `rq-strip` underneath. That strip is the only gradient in the system.

- The active item gets `aria-current="page"`, `on-nav` text at weight 600 and a 3px `aurora` underline. Inactive items are `on-nav-muted`.
- The **Acting as** switcher sits at the right for anyone with staff or board roles. Members without roles don't see it.
- Members and operators use the same bar with different menus. The wordmark is set in type ("RINQ", Space Grotesk 500, tracked 0.12em) until a logo exists.
