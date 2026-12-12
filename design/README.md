# RINQ design

The design work for RINQ: a design system and desktop mockups of the first screens.

## Design system: Rink Light

`system/` holds the source of truth. **Rink Light** is the default theme and **Rink Night** the dark theme.

| File | What it is |
|---|---|
| `system/tokens.json` | Every token: colours for both themes, type, spacing, radius, shadow, sizes. Edit this file first. |
| `system/tokens.css` | CSS custom properties and type classes generated from `tokens.json` by `build_tokens.py`. Don't edit it by hand. Switch themes with `data-theme="night"` on any element. |
| `system/build_tokens.py` | Regenerates `tokens.css`. Standard-library Python, no install. |
| `system/components.css` | Plain-CSS components (`rq-` prefix) built on the tokens. |
| `system/README.md` | The brand book: principles, voice, colour rules, type, spacing, layout, accessibility. |
| `system/components/*.md` | Guidelines for each component. |

The design system has a live, browsable version with component previews: <https://claude.ai/artifact/2GE5zH5jVxJiZ5nBvtSi5V>

After editing `tokens.json`, regenerate the CSS:

```sh
python3 design/system/build_tokens.py          # rewrite tokens.css
python3 design/system/build_tokens.py --check  # exit 1 if tokens.css is stale (for CI)
```

To use it in a page, load the fonts, then `tokens.css`, then `components.css`:

```html
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="design/system/tokens.css">
<link rel="stylesheet" href="design/system/components.css">
```

## Mockups

Desktop mockups of 6 screens in Rink Light: registration, My Week, shop, house account, rink schedule and facility. They use sample data.

- Mockups canvas: <https://claude.ai/artifact/9zb3voKHhZTWy2vvscwsSS>
- How we chose the direction (the explorations, including Swiss Sheet, Aurora Night and Editorial Green): <https://claude.ai/artifact/SpijQ1hCL72G2Lni5jJFF1>

These links are private to the owner until shared from claude.ai.
