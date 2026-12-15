"""
Traces the ice level from kd2 architects' sheet A1.0 (2023 roof deck and lift set, filed with the Chestnut Hill
Community Association) into public/facility/ice-level.svg, on the floor plan's 625 x 348 grid.

The sheet is vector, drawn in CAD layers. This keeps only the building's linework from the "Key plan - ice level"
(walls, columns, doors, windows, stairs, casework, the rink) and drops annotations, dimensions and the title block.

    python3 -m venv /tmp/v && /tmp/v/bin/pip install pymupdf
    curl -sLo /tmp/roofdeck.pdf https://www.chestnuthill.org/docs/2023_1214-Plans_RoofDeck-052-23-01.pdf
    /tmp/v/bin/python design/plans/trace_ice_level.py /tmp/roofdeck.pdf

Plan units match lib/facility-plan.ts: units = (pt - X0) * S + O, with pt the sheet's PDF points.
"""
import math
import sys

import pymupdf

KEY = pymupdf.Rect(948, 516, 1512, 852)  # the key plan on the sheet, in points
X0, Y0, S, OX, OY = 970.08, 542.88, 1.14583, 6, 6
W, H = 625, 348
# The rink's lines, in points: centre line, blue lines, goal lines; faceoff and centre circles.
CENTRE_X, BLUE_X, GOAL_X = 1206.5, (1155.5, 1257.0), (1048.2, 1364.7)
FACEOFF = [(1094.0, 614.5), (1094.0, 725.5), (1319.0, 614.5), (1319.0, 725.5)]
CENTRE = (1206.5, 670.0)

LAYERS = {  # CAD layer -> our class
    "AX-Wall": "wall", "A-Wall": "wall", "AX-Wall-Abov": "above", "S-COLS": "col", "AX-Door": "door",
    "AX-Glaz": "glaz", "AX-Glaz-Mull": "glaz", "AX-Stair": "stair", "AX-Case-Flor": "case", "AX-Flor": "rink",
}
STYLE = {
    "wall": 'fill="none" stroke="#1F2A3A" stroke-width="0.9" stroke-linecap="square"',
    "above": 'fill="none" stroke="#9AA4B2" stroke-width="0.4" stroke-dasharray="2 1.5"',
    "col": 'fill="#1F2A3A" stroke="#1F2A3A" stroke-width="0.3"',
    "door": 'fill="none" stroke="#8A95A8" stroke-width="0.35"',
    "glaz": 'fill="none" stroke="#5B9BD0" stroke-width="0.5"',
    "stair": 'fill="none" stroke="#9AA4B2" stroke-width="0.3"',
    "case": 'fill="none" stroke="#B49B7A" stroke-width="0.35"',
    "rink": 'fill="none" stroke="#3E6E96" stroke-width="0.8"',
    "red": 'fill="none" stroke="#D64646" stroke-opacity="0.7" stroke-width="0.55"',
    "redline": 'fill="none" stroke="#D64646" stroke-opacity="0.75" stroke-width="1.2"',
    "blue": 'fill="none" stroke="#2F6FE4" stroke-opacity="0.7" stroke-width="1.2"',
    "bluecircle": 'fill="none" stroke="#2F6FE4" stroke-opacity="0.7" stroke-width="0.55"',
}
ORDER = ["case", "stair", "door", "glaz", "above", "rink", "red", "redline", "blue", "bluecircle", "wall", "col"]


def u(x, y):
    return f"{(x - X0) * S + OX:.1f} {(y - Y0) * S + OY:.1f}"


def path(items):
    d = []
    for it in items:
        k = it[0]
        if k == "l":
            d.append(f"M{u(it[1].x, it[1].y)}L{u(it[2].x, it[2].y)}")
        elif k == "c":
            d.append(f"M{u(it[1].x, it[1].y)}C{u(it[2].x, it[2].y)} {u(it[3].x, it[3].y)} {u(it[4].x, it[4].y)}")
        elif k == "re":
            r = it[1]
            d.append(f"M{u(r.x0, r.y0)}L{u(r.x1, r.y0)}L{u(r.x1, r.y1)}L{u(r.x0, r.y1)}Z")
        elif k == "qu":
            q = it[1]
            d.append(f"M{u(q.ul.x, q.ul.y)}L{u(q.ur.x, q.ur.y)}L{u(q.lr.x, q.lr.y)}L{u(q.ll.x, q.ll.y)}Z")
    return "".join(d).replace(" -", "-")


def rink_class(r):
    """The rink layer holds boards and lines alike: sort them by where they sit."""
    cx, cy = (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2
    if r.width < 2 and r.height > 120:  # a full-width line across the ice
        if abs(cx - CENTRE_X) < 2:
            return "redline"
        if any(abs(cx - x) < 2 for x in BLUE_X):
            return "blue"
        if any(abs(cx - x) < 2 for x in GOAL_X):
            return "red"
    if math.dist((cx, cy), CENTRE) < 22 and max(r.width, r.height) < 45:
        return "bluecircle"
    if any(math.dist((cx, cy), f) < 34 for f in FACEOFF) and max(r.width, r.height) < 60:
        return "red"
    if any(abs(cx - x) < 12 for x in GOAL_X) and abs(cy - CENTRE[1]) < 12 and max(r.width, r.height) < 20:
        return "red"  # goal creases
    return "rink"


def main(pdf):
    page = pymupdf.open(pdf)[0]
    out = {k: [] for k in STYLE}
    for d in page.get_drawings():
        r = d["rect"]
        if not (r.x1 >= KEY.x0 and r.x0 <= KEY.x1 and r.y1 >= KEY.y0 and r.y0 <= KEY.y1):
            continue
        cls = LAYERS.get((d.get("layer") or "").split("|")[-1])
        if not cls:
            continue
        if cls == "rink":
            cls = rink_class(r)
        out[cls].append(path(d["items"]))
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">',
           "<!-- Traced from kd2 architects, sheet A1.0, key plan - ice level (design/plans/trace_ice_level.py). -->"]
    for k in ORDER:
        if out[k]:
            svg.append(f'<path {STYLE[k]} d="{"".join(out[k])}"/>')
    svg.append("</svg>")
    with open("public/facility/ice-level.svg", "w") as f:
        f.write("\n".join(svg) + "\n")
    print({k: len(v) for k, v in out.items() if v})


if __name__ == "__main__":
    main(sys.argv[1])
