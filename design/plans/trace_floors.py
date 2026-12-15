"""
Traces both floors from kd2 architects' sheet A1.0 (2023 roof deck and lift set, filed with the Chestnut Hill
Community Association) onto the floor plan's 625 x 364 grid:

    public/facility/ice-level.svg           the ice level's linework
    public/facility/second-floor.svg        the second floor's linework
    public/facility/second-floor-ghost.svg  what shows through from below: the rink, the east wing, the south rooms, the shell

The sheet is vector, drawn in CAD layers. This keeps only the building's linework from the two key plans
(walls, columns, doors, windows, stairs, casework, the rink) and drops annotations, dimensions and the title block.
The second floor's key plan sits 431.3 pt above the ice level's on the sheet, at the same scale.

    python3 -m venv /tmp/v && /tmp/v/bin/pip install pymupdf
    curl -sLo /tmp/roofdeck.pdf https://www.chestnuthill.org/docs/2023_1214-Plans_RoofDeck-052-23-01.pdf
    /tmp/v/bin/python design/plans/trace_floors.py /tmp/roofdeck.pdf

Plan units match lib/facility-plan.ts: units = (pt - X0) * S + O, with pt the sheet's PDF points.
"""
import math
import sys

import pymupdf

KEY = pymupdf.Rect(948, 516, 1512, 852)  # the ice level's key plan on the sheet, in points
UP = 431.3  # how far above it the second floor's key plan sits
BAND_Y = 756.0  # second floor rooms start south of here (ice-level points); north of it is open to the rink
EAST_X = 1438.0  # the east wing starts east of here
X0, Y0, S, OX, OY = 970.08, 542.88, 1.14583, 6, 6
W, H = 625, 364
# The rink's lines, in points: centre line, blue lines, goal lines; faceoff and centre circles.
CENTRE_X, BLUE_X, GOAL_X = 1206.5, (1155.5, 1257.0), (1048.2, 1364.7)
FACEOFF = [(1094.0, 614.5), (1094.0, 725.5), (1319.0, 614.5), (1319.0, 725.5)]
CENTRE = (1206.5, 670.0)

LAYERS = {  # CAD layer -> our class
    "AX-Wall": "wall", "A-Wall": "wall", "AX-Wall-Abov": "above", "S-COLS": "col", "AX-Door": "door",
    "AX-Glaz": "glaz", "AX-Glaz-Mull": "glaz", "AX-Stair": "stair", "AX-Case-Flor": "case", "AX-Flor": "rink",
    "A-Door": "door", "A-Glaz": "glaz", "A-Stair": "stair",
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
    "ghost": 'fill="none" stroke="#B9C1CD" stroke-width="0.6"',
    "ghostwall": 'fill="none" stroke="#B9C1CD" stroke-width="0.9"',
}
ORDER = ["case", "stair", "door", "glaz", "above", "rink", "red", "redline", "blue", "bluecircle", "wall", "col"]


DY = 0.0  # added to y while tracing the second floor, to land it on the ice level's coordinates


def u(x, y):
    return f"{(x - X0) * S + OX:.1f} {(y + DY - Y0) * S + OY:.1f}"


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


def drawings(page, region):
    """The key plan's drawings on our layers, with their class."""
    for d in page.get_drawings():
        r = d["rect"]
        if not (r.x1 >= region.x0 and r.x0 <= region.x1 and r.y1 >= region.y0 and r.y0 <= region.y1):
            continue
        cls = LAYERS.get((d.get("layer") or "").split("|")[-1])
        if cls:
            yield d, cls


def write(name, out, note):
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">', f"<!-- {note} -->"]
    for k in ORDER + ["ghost", "ghostwall"]:
        if out.get(k):
            svg.append(f'<path {STYLE[k]} d="{"".join(out[k])}"/>')
    svg.append("</svg>")
    with open(f"public/facility/{name}.svg", "w") as f:
        f.write("\n".join(svg) + "\n")
    print(name, {k: len(v) for k, v in out.items() if v})


def main(pdf):
    global DY
    page = pymupdf.open(pdf)[0]
    ice, ghost = {k: [] for k in STYLE}, {k: [] for k in STYLE}
    for d, cls in drawings(page, KEY):
        r = d["rect"]
        if cls == "rink":
            cls = rink_class(r)
            ghost["ghost"].append(path(d["items"]))
        elif cls == "wall" and (r.x0 + r.x1) / 2 > EAST_X:
            ghost["ghostwall"].append(path(d["items"]))
        elif cls in ("wall", "door", "glaz", "stair") and (r.y0 + r.y1) / 2 >= BAND_Y:
            ghost["ghost"].append(path(d["items"]))  # the rooms below the second floor, so it reads as sitting on them
        ice[cls].append(path(d["items"]))
    write("ice-level", ice, "Traced from kd2 architects, sheet A1.0, key plan - ice level (design/plans/trace_floors.py).")

    DY = UP
    second = {k: [] for k in STYLE}
    for d, cls in drawings(page, pymupdf.Rect(KEY.x0, KEY.y0 - UP, KEY.x1, KEY.y1 - UP)):
        r = d["rect"]
        cy = (r.y0 + r.y1) / 2 + UP
        if cls in ("rink", "case"):
            continue  # the rink and bleachers are the ice level's, shown greyed from below
        if cls == "wall" and cy < BAND_Y:
            ghost["ghostwall"].append(path(d["items"]))  # the arena's shell, rising past the second floor
        elif cy >= BAND_Y and (r.x0 + r.x1) / 2 < EAST_X + 6:
            second[cls].append(path(d["items"]))
    write("second-floor", second, "Traced from kd2 architects, sheet A1.0, key plan - second floor (design/plans/trace_floors.py).")
    write("second-floor-ghost", ghost, "The ice level under the second floor: rink, east wing, south rooms and shell, greyed.")


if __name__ == "__main__":
    main(sys.argv[1])
