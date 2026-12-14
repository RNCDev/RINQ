#!/usr/bin/env python3
"""Regenerate tokens.css from tokens.json.

Usage (from anywhere):  python3 design/system/build_tokens.py
Checks only (exit 1 if tokens.css is out of date):  python3 design/system/build_tokens.py --check

Standard library only. tokens.json is the source of truth; never edit tokens.css by hand.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "tokens.json"
OUT = HERE / "tokens.css"


def build(tokens: dict) -> str:
    themes = [t["id"] for t in tokens["color"]["themes"]]
    first, others = themes[0], themes[1:]

    def val(v, theme):
        return v if isinstance(v, str) else v.get(theme, v[first])

    def differs(v, theme):
        return not isinstance(v, str) and theme in v and v[theme] != v[first]

    out = [
        "/* RINQ design system: generated from tokens.json. Edit tokens.json, then regenerate. */",
        "/* Fonts (Google): Space Grotesk 400/500, Inter 400/500/600, JetBrains Mono 400/500 */",
        "",
        f':root, [data-theme="{first}"] {{',
    ]
    out += [f"  --{c['name']}: {val(c['value'], first)};" for c in tokens["color"]["tokens"]]
    out += [f"  --{s['name']}: {val(s['value'], first)};" for s in tokens.get("shadow", {}).get("tokens", [])]
    out += ["}", ""]

    # Later themes re-declare only what changes (colours), and every shadow.
    for theme in others:
        out.append(f'[data-theme="{theme}"] {{')
        out += [f"  --{c['name']}: {val(c['value'], theme)};" for c in tokens["color"]["tokens"] if differs(c["value"], theme)]
        out += [f"  --{s['name']}: {val(s['value'], theme)};" for s in tokens.get("shadow", {}).get("tokens", [])]
        out += ["}", ""]

    out.append(":root {")
    for family in ("spacing", "radius", "size", "motion"):
        out += [f"  --{t['name']}: {t['value']};" for t in tokens.get(family, {}).get("tokens", [])]
    out += [f"  --font-{k}: {v};" for k, v in tokens["type"]["families"].items()]
    out += ["}", ""]

    for group in tokens["type"]["groups"]:
        for s in group["styles"]:
            family = s.get("family", group["family"])
            decl = [
                f"font-family: var(--font-{family})",
                f"font-size: {s['fontSize']}",
                f"line-height: {s['lineHeight']}",
                f"font-weight: {s['fontWeight']}",
            ]
            if "letterSpacing" in s:
                decl.append(f"letter-spacing: {s['letterSpacing']}")
            if s["name"] == "label":
                decl.append("text-transform: uppercase")
            out.append(f".{s['name']} {{ " + "; ".join(decl) + "; }")
    return "\n".join(out) + "\n"


def main() -> int:
    css = build(json.loads(SRC.read_text(encoding="utf-8")))
    if "--check" in sys.argv[1:]:
        if OUT.exists() and OUT.read_text(encoding="utf-8") == css:
            print("tokens.css is up to date")
            return 0
        print("tokens.css is out of date: run python3 design/system/build_tokens.py", file=sys.stderr)
        return 1
    OUT.write_text(css, encoding="utf-8")
    print(f"wrote {OUT.relative_to(HERE.parent.parent)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
