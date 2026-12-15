/**
 * The ice level, traced from the key plan on kd2 architects' sheet A1.0 (2023 roof deck and lift set, filed with the
 * Chestnut Hill Community Association), with the east wing's room order from the 2024 locker room addition sheet.
 * Measurements are in key-plan pixels (the sheet rendered at 300 dpi, the key plan cropped at 3950, 2150), and `kp`
 * maps them onto the plan's 625 × 364 grid. North is up; the rink runs east–west. The linework itself is traced from
 * the sheet's vectors by design/plans/trace_floors.py into public/facility/ (one SVG per floor, and the ice level greyed under the second), on the same grid.
 */
export const PLAN = { w: 625, h: 364 };
const X0 = 92, Y0 = 112, S = 0.275, OX = 6, OY = 6;

/** Plan units from key-plan pixels. */
export const ux = (px: number) => Math.round((px - X0) * S + OX);
export const uy = (py: number) => Math.round((py - Y0) * S + OY);
/** A room's box on the plan from its key-plan corners. */
export const kp = (x0: number, y0: number, x1: number, y1: number) => ({ x: ux(x0), y: uy(y0), w: ux(x1) - ux(x0), h: uy(y1) - uy(y0) });
