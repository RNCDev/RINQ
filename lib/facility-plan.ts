/**
 * The ice level, traced from the key plan on kd2 architects' sheet A1.0 (2023 roof deck and lift set, filed with the
 * Chestnut Hill Community Association), with the east wing's room order from the 2024 locker room addition sheet.
 * Measurements are in key-plan pixels (the sheet rendered at 300 dpi, the key plan cropped at 3950, 2150), and `kp`
 * maps them onto the plan's 625 × 348 grid. North is up; the rink runs east–west.
 */
export const PLAN = { w: 625, h: 348 };
const X0 = 92, Y0 = 112, S = 0.275, OX = 6, OY = 6;

/** Plan units from key-plan pixels. */
export const ux = (px: number) => Math.round((px - X0) * S + OX);
export const uy = (py: number) => Math.round((py - Y0) * S + OY);
/** A room's box on the plan from its key-plan corners. */
export const kp = (x0: number, y0: number, x1: number, y1: number) => ({ x: ux(x0), y: uy(y0), w: ux(x1) - ux(x0), h: uy(y1) - uy(y0) });
/** SVG transform that draws key-plan pixels in plan units. */
export const KP_TRANSFORM = `translate(${OX} ${OY}) scale(${S}) translate(${-X0} ${-Y0})`;

/** The building's outline at ice level, without the planned club locker room addition. */
export const SHELL: [number, number][] = [
  [92, 112], [2040, 112], [2040, 350], [2230, 350], [2230, 892], [2320, 892], [2320, 1050], [2235, 1050], [2235, 1168],
  [2255, 1168], [2255, 1312], [2040, 1312], [2040, 1328], [92, 1328],
];
/** The planned club locker room addition at the north end of the east wing. */
export const ADDITION: [number, number][] = [[2040, 144], [2230, 144], [2230, 350], [2040, 350]];

/** The rink: boards, corner radius, and its lines (goal lines, blue lines, centre line), faceoff circles and creases. */
export const RINK = {
  x0: 178, y0: 243, x1: 1968, y1: 1048, r: 200,
  goal: [418, 1738], blue: [865, 1288], centre: 1076,
  faceoff: [[608, 410], [608, 872], [1545, 410], [1545, 872]] as [number, number][], faceoffR: 112,
  centreCircle: { x: 1076, y: 641, r: 77 }, creaseR: 37,
};

/** Stairs, as boxes with treads drawn across their long side. */
export const STAIRS: [number, number, number, number][] = [
  [200, 190, 240, 262], [1888, 190, 1925, 262], [515, 1135, 565, 1300], [1535, 1135, 1578, 1300], [265, 1100, 302, 1127],
];
/** The player benches on the north side. */
export const BENCHES = { x0: 765, y0: 187, x1: 1390, y1: 243 };
/** The corridor wall along the south band of rooms. */
export const SOUTH_BAND = { y0: 1127, y1: 1325 };
