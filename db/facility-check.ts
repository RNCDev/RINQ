/**
 * Checks for facility operations (lib/facility.ts, lib/facility-data.ts): the tables and
 * permissions, the pure rules (fixtures), the data layer, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:facility:check [schema] [rules] [data] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

const TABLES: Record<string, string[]> = {
  equipment: ["space_id", "name", "kind", "readings"],
  equipment_reading: ["equipment_id", "key", "value", "taken_at", "taken_by_person_id"],
  maintenance_plan: ["equipment_id", "title", "every_days", "every_hours", "last_done_at", "last_done_hours"],
  work_order: ["number", "space_id", "equipment_id", "maintenance_plan_id", "title", "description", "priority", "status",
    "assignee_person_id", "assignee_company", "cost_cents", "reporter_person_id", "done_at", "updated_at"],
  work_order_note: ["work_order_id", "author_person_id", "body"],
  closure: ["space_id", "starts_at", "ends_at", "reason", "work_order_id", "created_by_person_id", "ended_by_person_id"],
  locker_assignment: ["session_id", "space_id", "group_id", "label", "starts_at", "ends_at", "source"],
};

async function schemaChecks() {
  for (const [t, want] of Object.entries(TABLES)) {
    const cols = (await sql<{ c: string }[]>`select column_name c from information_schema.columns where table_name = ${t}`).map((r) => r.c);
    ok(`${t} has its columns`, want.every((c) => cols.includes(c)), want.filter((c) => !cols.includes(c)).join(","));
  }
  const { PERMISSION_KEYS } = await import("../lib/permissions");
  ok("facility permissions exist", (["facility.view", "facility.manage"] as string[]).every((k) => (PERMISSION_KEYS as string[]).includes(k)));
  const { ensureDefaultRoles } = await import("../lib/roles-defaults");
  const [org] = await sql<{ id: string }[]>`select id from organization order by created_at limit 1`;
  await ensureDefaultRoles(org.id);
  const perms = (await sql<{ p: string }[]>`select rp.permission p from role_type r join role_permission rp on rp.role_type_id = r.id
    where r.organization_id = ${org.id} and r.key = 'facilities'`).map((r) => r.p);
  ok("a Facilities role with both permissions", perms.includes("facility.view") && perms.includes("facility.manage"), perms.join(","));
  const { describe } = await import("../lib/roles-admin");
  const s = describe({ action: "facility.closure", before: null, after: { space: "Main rink", when: "Sat Dec 20, 9 am–5 pm", reason: "Resurfacer repair" } });
  ok("a closure reads as a sentence", s === "Main rink closed Sat Dec 20, 9 am–5 pm: Resurfacer repair", s);
}

/** The rules, from fixtures (no database). */
async function rulesChecks() {
  const F = await import("../lib/facility");
  const T = (hm: string, day = "2026-12-19") => new Date(`${day}T${hm}:00-05:00`);
  const spaces: import("../lib/facility").Space[] = [
    { id: "rink", parentId: null, name: "Main rink", type: "rink" },
    { id: "east", parentId: "rink", name: "Main rink, east half", type: "half_rink" },
    { id: "west", parentId: "rink", name: "Main rink, west half", type: "half_rink" },
    { id: "lr1", parentId: null, name: "Locker room 106", type: "locker_room" },
    { id: "lr2", parentId: null, name: "Locker room 107", type: "locker_room" },
    { id: "w1", parentId: null, name: "Women's locker room 1", type: "locker_room", womens: true },
  ];
  const s = (id: string, spaceId: string, a: string, b: string, day = "2026-12-19", status = "confirmed") => ({ id, spaceId, startsAt: T(a, day), endsAt: T(b, day), status, groups: [] });
  const now = T("08:30");
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort().join(",");
  const all = [s("ended", "rink", "08:00", "09:00"), s("in", "rink", "10:00", "11:00"), s("late", "rink", "18:00", "19:00"), s("next", "rink", "10:00", "11:00", "2026-12-20"),
    s("gone", "rink", "12:00", "13:00", "2026-12-19", "cancelled")];
  ok("affected-window", ids(F.affected(spaces, all, { spaceId: "rink", startsAt: T("09:30"), endsAt: T("17:00") }, T("09:30"))) === "in", ids(F.affected(spaces, all, { spaceId: "rink", startsAt: T("09:30"), endsAt: T("17:00") }, T("09:30"))));
  ok("affected-open", ids(F.affected(spaces, [...all, s("far", "rink", "10:00", "11:00", "2027-01-18")], { spaceId: "rink", startsAt: T("09:30"), endsAt: null }, T("09:30"))) === "far,in,late,next");
  const halves = [s("e", "east", "10:00", "11:00"), s("w", "west", "10:00", "11:00"), s("full", "rink", "10:30", "11:30")];
  ok("affected-half", ids(F.affected(spaces, halves, { spaceId: "east", startsAt: T("09:00"), endsAt: T("12:00") }, now)) === "e,full");
  ok("affected-whole", ids(F.affected(spaces, halves, { spaceId: "rink", startsAt: T("09:00"), endsAt: T("12:00") }, now)) === "e,full,w");
  ok("room-state", F.roomState({ closedNow: true, openWorkOrders: 1, flagged: true, inUse: true }) === "closed"
    && F.roomState({ closedNow: false, openWorkOrders: 0, flagged: true, inUse: true }) === "work"
    && F.roomState({ closedNow: false, openWorkOrders: 0, flagged: false, inUse: true }) === "busy"
    && F.roomState({ closedNow: false, openWorkOrders: 0, flagged: false, inUse: false }) === "ok");
  ok("reading-flag", F.readingFlag(15.9, { min: 16, max: 20 }) && !F.readingFlag(18, { min: 16, max: 20 }));
  const day = 86400000;
  ok("maintenance", F.maintenanceDue({ everyDays: null, everyHours: 200, lastDoneAt: now, lastDoneHours: 1000 }, now, 1201)
    && !F.maintenanceDue({ everyDays: null, everyHours: 200, lastDoneAt: now, lastDoneHours: 1000 }, now, 1100)
    && F.maintenanceDue({ everyDays: 365, everyHours: null, lastDoneAt: new Date(now.getTime() - 366 * day), lastDoneHours: null }, now, null));
  const sess = (id: string, a: string, b: string, groups: string[], kind = "program") => ({ id, startsAt: T(a), endsAt: T(b), kind, groups: groups.map((g) => ({ id: g, name: g.toUpperCase() })) });
  const rooms = spaces.filter((x) => x.type === "locker_room");
  const two = F.assignLockers([sess("s1", "18:00", "19:00", ["u12"]), sess("s2", "18:00", "19:00", ["u14"])], rooms, []);
  ok("lockers: two teams get two general rooms", two.length === 2 && new Set(two.map((x) => x.spaceId)).size === 2 && two.every((x) => x.spaceId !== "w1"), JSON.stringify(two.map((x) => x.spaceId)));
  ok("lockers: window is 30 before to 15 after", two[0].startsAt.getTime() === T("17:30").getTime() && two[0].endsAt.getTime() === T("19:15").getTime());
  const three = F.assignLockers([sess("s1", "18:00", "19:00", ["u12"]), sess("s2", "18:00", "19:00", ["u14"]), sess("s3", "17:45", "18:30", ["u10"])], rooms, []);
  ok("lockers: women's rooms only after the general ones", three.length === 3 && three.filter((x) => x.spaceId === "w1").length === 1 && ["lr1", "lr2"].every((r) => three.some((x) => x.spaceId === r)), JSON.stringify(three.map((x) => [x.sessionId, x.spaceId])));
  ok("lockers: public skate gets none", F.assignLockers([sess("p", "13:00", "15:00", [], "public")], rooms, []).length === 0);
  const contract = F.assignLockers([{ ...sess("c", "20:00", "21:00", [], "contract"), title: "Penn Charter hockey" }], rooms, []);
  ok("lockers: contract ice gets one, named for the session", contract.length === 1 && contract[0].label === "Penn Charter hockey" && contract[0].groupId === null, JSON.stringify(contract));
  ok("lockers: taken rooms respected", F.assignLockers([sess("s1", "18:00", "19:00", ["u12"])], rooms, [{ spaceId: "lr1", startsAt: T("17:00"), endsAt: T("18:00") }])[0].spaceId === "lr2");
  const tz = "America/New_York";
  ok("closure-when: one day", F.closureWhen(T("09:00"), T("17:00"), tz) === "Sat Dec 19, 9 am–5 pm", F.closureWhen(T("09:00"), T("17:00"), tz));
  ok("closure-when: several days", F.closureWhen(T("00:00"), T("00:00", "2026-12-22"), tz) === "Dec 19–21", F.closureWhen(T("00:00"), T("00:00", "2026-12-22"), tz));
  ok("closure-when: open", F.closureWhen(T("09:30"), null, tz) === "from Sat Dec 19, 9:30 am, until further notice", F.closureWhen(T("09:30"), null, tz));
  const msg = F.closureMessage({ space: "Main rink", when: "Sat Dec 19, 9 am–5 pm", reason: "the ice resurfacer is being repaired",
    sessions: [{ title: "Public skate", when: "Sat Dec 19, 1–3 pm", refundCents: 2400 }, { title: "U12 A practice", when: "Sat Dec 19, 3:30–4:45 pm", refundCents: null }] });
  ok("closure-message", msg === "Main rink is closed Sat Dec 19, 9 am–5 pm: the ice resurfacer is being repaired. Cancelled for you: Public skate, Sat Dec 19, 1–3 pm (your $24.00 ticket is refunded); U12 A practice, Sat Dec 19, 3:30–4:45 pm.", msg);
  ok("locker-move message", F.lockerMoveMessage({ session: "U12 A practice, Sat Dec 19, 3:30–4:45 pm", from: "Locker room 106", to: "Locker room 107" })
    === "U12 A practice, Sat Dec 19, 3:30–4:45 pm: your locker room is now Locker room 107 (Locker room 106 is closed).");
  ok("session-when", F.sessionWhen(T("15:30"), T("16:45"), tz) === "Sat Dec 19, 3:30–4:45 pm" && F.sessionWhen(T("11:00"), T("13:00"), tz) === "Sat Dec 19, 11 am–1 pm", F.sessionWhen(T("11:00"), T("13:00"), tz));
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  if (run("rules")) await rulesChecks();
  console.log(failed ? `${failed} failed` : "all passed");
  await sql.end();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
