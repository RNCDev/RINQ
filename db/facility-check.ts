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
  ok("room-state: a half closed now marks the rink for attention, not out of service",
    F.roomState({ closedNow: false, openWorkOrders: 0, flagged: false, inUse: false, partClosed: true } as Parameters<typeof F.roomState>[0]) === "work");
  const wt = (v: string, tz: string) => (typeof F.wallTime === "function" ? F.wallTime(v, tz)?.toISOString() : "missing");
  ok("wall-time: 9 am in Los Angeles is 17:00 UTC", wt("2026-12-19T09:00", "America/Los_Angeles") === "2026-12-19T17:00:00.000Z", String(wt("2026-12-19T09:00", "America/Los_Angeles")));
  ok("wall-time: noon after the spring change in Philadelphia is 16:00 UTC", wt("2027-03-14T12:00", "America/New_York") === "2027-03-14T16:00:00.000Z");
  ok("wall-time: junk is refused", wt("Saturday", "America/New_York") === undefined);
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

/** The data layer against rinq_dev. Throwaway rows tagged "Facility Check", cleaned up. */
async function dataChecks() {
  const D = await import("../lib/facility-data");
  const { can } = await import("../lib/rbac");
  const { listPersonas } = await import("../lib/personas");
  const TAG = "Facility Check";
  const [org] = await sql<{ id: string; tz: string }[]>`select id, timezone tz from organization order by created_at limit 1`;
  const cleanup = async () => {
    const sp = (await sql<{ id: string }[]>`select id from space where name like ${TAG + "%"}`).map((r) => r.id);
    const people = (await sql<{ id: string }[]>`select id from person where last_name = ${TAG}`).map((r) => r.id);
    const groups = (await sql<{ id: string }[]>`select id from person_group where name like ${TAG + "%"}`).map((r) => r.id);
    const sess = (await sql<{ id: string }[]>`select id from scheduled_session where space_id = any(${sp}::uuid[])`).map((r) => r.id);
    const eq = (await sql<{ id: string }[]>`select id from equipment where space_id = any(${sp}::uuid[])`).map((r) => r.id);
    await sql`delete from message where conversation_id in (select id from conversation where person_id = any(${people}::uuid[]))`;
    await sql`delete from conversation where person_id = any(${people}::uuid[])`;
    await sql`delete from locker_assignment where session_id = any(${sess}::uuid[]) or space_id = any(${sp}::uuid[])`;
    await sql`delete from closure where space_id = any(${sp}::uuid[])`;
    await sql`delete from work_order_note where work_order_id in (select id from work_order where space_id = any(${sp}::uuid[]))`;
    await sql`delete from work_order where space_id = any(${sp}::uuid[])`;
    await sql`delete from equipment_reading where equipment_id = any(${eq}::uuid[])`;
    await sql`delete from maintenance_plan where equipment_id = any(${eq}::uuid[])`;
    await sql`delete from equipment where id = any(${eq}::uuid[])`;
    await sql`delete from ticket_order where session_id = any(${sess}::uuid[])`;
    await sql`delete from session_eligible_group where session_id = any(${sess}::uuid[])`;
    await sql`delete from session_participant where session_id = any(${sess}::uuid[])`;
    await sql`delete from scheduled_session where id = any(${sess}::uuid[])`;
    await sql`delete from role_assignment where scope_group_id = any(${groups}::uuid[]) or person_id = any(${people}::uuid[])`;
    await sql`delete from group_member where group_id = any(${groups}::uuid[])`;
    await sql`delete from person_group where id = any(${groups}::uuid[])`;
    await sql`delete from guardianship where guardian_person_id = any(${people}::uuid[])`;
    await sql`delete from audit_event where after::text like ${"%" + TAG + "%"}`;
    await sql`delete from space where parent_space_id = any(${sp}::uuid[])`;
    await sql`delete from space where id = any(${sp}::uuid[])`;
    await sql`delete from person where id = any(${people}::uuid[])`;
  };
  await cleanup();
  try {
    await D.ensureFacility(org.id);
    const count = async () => (await sql<{ n: number }[]>`select count(*)::int n from space where organization_id = ${org.id}`)[0].n;
    const rooms1 = await count();
    await D.ensureFacility(org.id);
    ok("ensure-idempotent: same rooms the second time", (await count()) === rooms1 && rooms1 >= 25, String(rooms1));

    const admin = (await sql<{ id: string }[]>`select ra.person_id id from role_assignment ra join role_type rt on rt.id = ra.role_type_id
      where rt.key = 'club_admin' and ra.scope_group_id is null limit 1`)[0].id;
    const { personas } = await listPersonas();
    let member: string | null = null;
    for (const p of personas) if (p.personId && p.personId !== admin && !(await can(p.personId, "facility.manage"))) { member = p.personId; break; }
    if (!member) throw new Error("no persona without facility.manage");

    const [kitchen] = await sql<{ id: string; a: { x: number; y: number; w: number; h: number } }[]>`select id, attributes a from space where organization_id = ${org.id} and name = 'Kitchen'`;
    ok("saveLayout: an admin moves a room", (await D.saveLayout(admin, [{ id: kitchen.id, x: kitchen.a.x + 10, y: kitchen.a.y, w: kitchen.a.w, h: kitchen.a.h }])) === "ok");
    await D.ensureFacility(org.id);
    const [moved] = await sql<{ x: number; guess: boolean | null }[]>`select (attributes->>'x')::int x, (attributes->>'guess')::boolean guess from space where id = ${kitchen.id}`;
    ok("ensure-idempotent: a moved room keeps its position, no longer a guess", moved.x === kitchen.a.x + 10 && !moved.guess, JSON.stringify(moved));
    await sql`update space set attributes = ${JSON.stringify(kitchen.a)}::jsonb where id = ${kitchen.id}`;

    // A throwaway sheet with a half, two locker rooms, a family and sessions.
    const [fac] = await sql<{ id: string }[]>`select id from facility where organization_id = ${org.id} limit 1`;
    const typeId = async (key: string) => (await sql<{ id: string }[]>`select id from space_type where organization_id = ${org.id} and key = ${key}`)[0].id;
    const [ice] = await sql<{ id: string }[]>`insert into space (organization_id, facility_id, space_type_id, name, attributes)
      values (${org.id}, ${fac.id}, ${await typeId("rink")}, ${TAG + " ice"}, ${JSON.stringify({ floor: 1, x: 0, y: 0, w: 10, h: 10 })}::jsonb) returning id`;
    const [lr1] = await sql<{ id: string }[]>`insert into space (organization_id, facility_id, space_type_id, name) values (${org.id}, ${fac.id}, ${await typeId("locker_room")}, ${TAG + " LR 1"}) returning id`;
    await sql`insert into space (organization_id, facility_id, space_type_id, name) values (${org.id}, ${fac.id}, ${await typeId("locker_room")}, ${TAG + " LR 2"})`;
    const person = async (first: string, dob: string) => (await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, date_of_birth) values (${org.id}, ${first}, ${TAG}, ${dob}) returning id`)[0].id;
    const guardian = await person("Gail", "1980-01-01"), kidA = await person("Ann", "2014-01-01"), kidB = await person("Ben", "2016-01-01"),
      buyer = await person("Bo", "1985-01-01"), bystander = await person("Max", "1990-01-01"), coach = await person("Cory", "1975-01-01");
    for (const k of [kidA, kidB]) await sql`insert into guardianship (organization_id, guardian_person_id, minor_person_id) values (${org.id}, ${guardian}, ${k})`;
    const group = async (name: string, who: string) => {
      const [g] = await sql<{ id: string }[]>`insert into person_group (organization_id, name, kind) values (${org.id}, ${name}, 'team') returning id`;
      await sql`insert into group_member (organization_id, group_id, person_id) values (${org.id}, ${g.id}, ${who})`;
      return g.id;
    };
    const teamA = await group(TAG + " A", kidA), teamB = await group(TAG + " B", kidB);
    // Any role that runs a team: the seed has program_head, the demo data has team_owner and team_manager.
    const [coachRoleRow] = await sql<{ id: string }[]>`select rt.id from role_type rt
      join role_permission rp on rp.role_type_id = rt.id and rp.permission = 'team.manage'
      where rt.organization_id = ${org.id} order by (rt.key = 'program_head') desc, rt.key limit 1`;
    if (!coachRoleRow) throw new Error("no role with team.manage in this organization: load the seed or the demo data first");
    const coachRole = coachRoleRow.id;
    await sql`insert into role_assignment (organization_id, person_id, role_type_id, scope_group_id, starts_on) values (${org.id}, ${coach}, ${coachRole}, ${teamA}, current_date - 1)`;
    const H = 3600000, day = 24 * H, base = Math.ceil(Date.now() / day) * day + 2 * day; // midnight UTC, two days out
    const at = (ms: number) => new Date(base + ms);
    const iso = (ms: number) => at(ms).toISOString();
    const session = async (title: string, a: number, b: number, team: string | null, space = ice.id) => {
      const [x] = await sql<{ id: string }[]>`insert into scheduled_session (organization_id, space_id, title, starts_at, ends_at) values (${org.id}, ${space}, ${title}, ${iso(a)}, ${iso(b)}) returning id`;
      if (team) await sql`insert into session_eligible_group (organization_id, session_id, group_id) values (${org.id}, ${x.id}, ${team})`;
      return x.id;
    };
    const s1 = await session(TAG + " A practice", 14 * H, 15 * H, teamA), s2 = await session(TAG + " B practice", 16 * H, 17 * H, teamB),
      s3 = await session(TAG + " A late", 22 * H, 23 * H, teamA), far = await session(TAG + " far", 30 * day + 14 * H, 30 * day + 15 * H, null);
    let n = 0;
    const order = (status: string, buyerId: string | null, cents: number) => sql`insert into ticket_order (organization_id, session_id, code, buyer_name, buyer_email, buyer_person_id, channel, status, total_cents)
      values (${org.id}, ${s1}, ${"FCHK" + ++n + Date.now()}, 'Bo', ${buyerId ? null : "guest@example.com"}, ${buyerId}, 'online', ${status}, ${cents})`;
    await order("valid", buyer, 2400); await order("valid", null, 1200); await order("checked_in", bystander, 2400); await order("void", bystander, 2400);
    await sql`insert into locker_assignment (organization_id, session_id, space_id, group_id, label, starts_at, ends_at, source)
      values (${org.id}, ${s1}, ${lr1.id}, ${teamA}, ${TAG + " A"}, ${iso(13.5 * H)}, ${iso(15.25 * H)}, 'manual')`;

    // Refused for a member.
    const closures = async () => (await sql<{ n: number }[]>`select count(*)::int n from closure where space_id = ${ice.id}`)[0].n;
    ok("refused: a member can't close the ice", (await D.createClosure(member, { spaceId: ice.id, startsAt: at(13 * H), endsAt: at(18 * H), reason: "x" })) === "notfound" && (await closures()) === 0);
    ok("refused: a member can't move rooms", (await D.saveLayout(member, [{ id: ice.id, x: 50, y: 0, w: 10, h: 10 }])) === "notfound");

    // A closure 13:00–18:00 two days out.
    const r = await D.createClosure(admin, { spaceId: ice.id, startsAt: at(13 * H), endsAt: at(18 * H), reason: "the ice resurfacer is being repaired" });
    ok("closure: created", typeof r === "object" && r.cancelled === 2 && r.refunded === 2, JSON.stringify(r));
    const st = Object.fromEntries((await sql<{ id: string; status: string; why: string | null }[]>`select id, status::text status, cancelled_reason why from scheduled_session where id in (${s1}, ${s2}, ${s3})`).map((x) => [x.id, x]));
    ok("closure-cancels: inside cancelled with the reason, outside not", st[s1].status === "cancelled" && st[s1].why === "the ice resurfacer is being repaired" && st[s2].status === "cancelled" && st[s3].status !== "cancelled");
    const orders = (await sql<{ status: string; buyer: string | null; email: string | null }[]>`select status::text status, buyer_person_id buyer, buyer_email email from ticket_order where session_id = ${s1} order by code`);
    ok("closure-tickets: valid orders void, checked-in and void left alone", orders.filter((o) => o.status === "void").length === 3 && orders.filter((o) => o.status === "checked_in").length === 1, JSON.stringify(orders));
    const inbox = async (who: string) => (await sql<{ body: string }[]>`select m.body from message m join conversation c on c.id = m.conversation_id where c.person_id = ${who} order by m.created_at, m.id`).map((x) => x.body);
    const g = await inbox(guardian);
    ok("closure-one-message: the guardian of two gets one message naming both", g.length === 1 && g[0].includes(TAG + " A practice") && g[0].includes(TAG + " B practice") && !g[0].includes("A late"), JSON.stringify(g));
    const b = await inbox(buyer);
    ok("closure-one-message: the ticket buyer hears about the refund", b.length === 1 && b[0].includes("$24.00 ticket is refunded"), JSON.stringify(b));
    ok("closure-one-message: nobody else", (await inbox(bystander)).length === 0);
    const [{ moved: lockerMoved }] = await sql<{ moved: number }[]>`select count(*)::int moved from locker_assignment where session_id = ${s1} and space_id = ${lr1.id}`;
    ok("closure: a cancelled session's locker room is freed", lockerMoved === 0);

    // An open-ended closure reaches a session a month out.
    await D.createClosure(admin, { spaceId: ice.id, startsAt: at(20 * day), endsAt: null, reason: "the compressor failed" });
    const [{ s: farStatus }] = await sql<{ s: string }[]>`select status::text s from scheduled_session where id = ${far}`;
    ok("closure-open: a session a month out is cancelled", farStatus === "cancelled");
    const [{ n: inside }] = await sql<{ n: number }[]>`select count(*)::int n from scheduled_session s where s.id = ${far} and ${D.notClosed(sql`s.space_id`, sql`s.starts_at`, sql`s.ends_at`)}`;
    const [{ n: outside }] = await sql<{ n: number }[]>`select count(*)::int n from scheduled_session s where s.id = ${s3} and ${D.notClosed(sql`s.space_id`, sql`s.starts_at`, sql`s.ends_at`)}`;
    ok("generators-skip: the closed-window predicate", inside === 0 && outside === 1, `${inside} ${outside}`);

    // A locker room closure moves the assignment and tells the coach.
    const s4 = await session(TAG + " A Sunday", 3 * day + 14 * H, 3 * day + 15 * H, teamA);
    await sql`insert into locker_assignment (organization_id, session_id, space_id, group_id, label, starts_at, ends_at, source)
      values (${org.id}, ${s4}, ${lr1.id}, ${teamA}, ${TAG + " A"}, ${iso(3 * day + 13.5 * H)}, ${iso(3 * day + 15.25 * H)}, 'manual')`;
    await D.createClosure(admin, { spaceId: lr1.id, startsAt: at(3 * day), endsAt: at(4 * day), reason: "a leak" });
    const [now4] = await sql<{ space: string }[]>`select space_id space from locker_assignment where session_id = ${s4}`;
    ok("locker-move: the assignment moved to another room", now4 !== undefined && now4.space !== lr1.id, JSON.stringify(now4));
    ok("locker-move: the coach is told", (await inbox(coach)).some((m) => m.includes("your locker room is now")), JSON.stringify(await inbox(coach)));

    // Work orders.
    const w = await D.reportProblem(member, { spaceId: ice.id, title: TAG + " net torn", description: "" });
    const w2 = await D.reportProblem(member, { spaceId: ice.id, title: TAG + " light out", description: "" });
    ok("report: any member reports; numbers go up", typeof w === "object" && typeof w2 === "object" && w2.number === w.number + 1, JSON.stringify([w, w2]));
    ok("report: an empty title is refused", (await D.reportProblem(member, { spaceId: ice.id, title: "  ", description: "" })) === "invalid");
    ok("report: the reporter sees it", (await D.myReports(member)).some((x) => typeof w === "object" && x.number === w.number));
    ok("refused: a member can't change a work order", typeof w === "object" && (await D.updateWorkOrder(member, w.number, { status: "done" })) === "notfound");
    const before = (await inbox(member)).length;
    ok("report: staff mark it done", typeof w === "object" && (await D.updateWorkOrder(admin, w.number, { status: "done", costCents: 4500, note: "Replaced" })) === "ok");
    const told = (await inbox(member)).slice(before);
    ok("report: the reporter is told it's done", told.some((m) => m.includes("is done")), JSON.stringify(told));

    // Equipment, readings and maintenance.
    const [eq] = await sql<{ id: string }[]>`insert into equipment (organization_id, space_id, name, kind, readings)
      values (${org.id}, ${ice.id}, ${TAG + " compressor"}, 'compressor', ${JSON.stringify({ psi: { label: "Oil pressure", unit: "psi", min: 30, max: 60 } })}::jsonb) returning id`;
    ok("refused: a member can't log a reading", (await D.logReading(member, eq.id, "psi", 40)) === "notfound");
    ok("reading: an unknown key is refused", (await D.logReading(admin, eq.id, "nope", 40)) === "invalid");
    ok("reading: logged", (await D.logReading(admin, eq.id, "psi", 24)) === "ok");
    const view = await D.facilityView(admin, ice.id);
    ok("reading: out of range is flagged on the panel", view?.panel?.equipment.find((e) => e.id === eq.id)?.readings.find((x) => x.key === "psi")?.flagged === true, JSON.stringify(view?.panel?.equipment));
    ok("facilityView: null for someone without See the facility", (await D.facilityView(bystander)) === null);
    await sql`insert into maintenance_plan (organization_id, equipment_id, title, every_days, last_done_at) values (${org.id}, ${eq.id}, ${TAG + " service"}, 1, now() - interval '2 days')`;
    const dueWOs = async () => (await sql<{ n: number }[]>`select count(*)::int n from work_order where equipment_id = ${eq.id} and maintenance_plan_id is not null and status not in ('done', 'cancelled')`)[0].n;
    await D.facilityCatchUp(org.id);
    ok("maintenance: a due plan opens one work order", (await dueWOs()) === 1);
    await D.facilityCatchUp(org.id);
    ok("maintenance: not twice", (await dueWOs()) === 1);
    const t0 = Date.now();
    const many = await Promise.race([Promise.all(Array.from({ length: 8 }, () => D.facilityCatchUp(org.id))).then(() => "done"), new Promise((res) => setTimeout(() => res("hung"), 15000))]);
    ok("catchup-concurrent: eight at once finish", many === "done", `${many} ${Date.now() - t0} ms`);
    ok("catchup-concurrent: still one work order", (await dueWOs()) === 1);
    // Cancelling a maintenance work order skips that service: the plan doesn't open another until it's due again.
    const [due] = await sql<{ number: number }[]>`select number from work_order where equipment_id = ${eq.id} and maintenance_plan_id is not null and status not in ('done', 'cancelled')`;
    ok("maintenance-cancel: cancelled", (await D.updateWorkOrder(admin, due.number, { status: "cancelled" })) === "ok");
    await D.facilityCatchUp(org.id);
    ok("maintenance-cancel: no new work order straight away", (await dueWOs()) === 0, String(await dueWOs()));
    const s5 = await session(TAG + " B Monday", 4 * day + 14 * H, 4 * day + 15 * H, teamB);
    await D.facilityCatchUp(org.id);
    const [{ n: got }] = await sql<{ n: number }[]>`select count(*)::int n from locker_assignment where session_id = ${s5}`;
    ok("lockers: catch-up gives a new session a room", got === 1, String(got));
    await Promise.all(Array.from({ length: 4 }, () => D.facilityCatchUp(org.id)));
    const [{ n: got2 }] = await sql<{ n: number }[]>`select count(*)::int n from locker_assignment where session_id = ${s5}`;
    ok("lockers: and only one", got2 === 1, String(got2));
    const [cur] = await sql<{ space: string; label: string }[]>`select space_id space, label from locker_assignment where session_id = ${s5}`;
    const [other] = await sql<{ id: string }[]>`select s.id from space s join space_type t on t.id = s.space_type_id where s.organization_id = ${org.id} and t.key = 'locker_room'
      and s.id <> ${cur.space} and not coalesce((s.attributes->>'planned')::boolean, false)
      and not exists (select 1 from locker_assignment l where l.space_id = s.id and l.starts_at < ${iso(4 * day + 15.25 * H)} and l.ends_at > ${iso(4 * day + 13.5 * H)})
      and not exists (select 1 from closure c where c.space_id = s.id and c.starts_at < ${iso(4 * day + 15.25 * H)} and (c.ends_at is null or c.ends_at > ${iso(4 * day + 13.5 * H)})) order by s.name limit 1`;
    ok("locker-change: set", (await D.setLocker(admin, s5, other.id, cur.label)) === "ok");
    const after = await sql<{ space: string }[]>`select space_id space from locker_assignment where session_id = ${s5}`;
    ok("locker-change: the team moves rooms instead of holding two", after.length === 1 && after[0].space === other.id, JSON.stringify(after));
    // The panel sends which room it moves from; the team's own label and group stay.
    const [lr2] = await sql<{ id: string }[]>`select id from space where name = ${TAG + " LR 2"}`;
    const [{ gid: gBefore }] = await sql<{ gid: string | null }[]>`select group_id gid from locker_assignment where session_id = ${s5}`;
    ok("locker-change: from a room, with the session title as label", (await D.setLocker(admin, s5, lr2.id, TAG + " B Monday", other.id)) === "ok");
    const after2 = await sql<{ space: string; gid: string | null; label: string }[]>`select space_id space, group_id gid, label from locker_assignment where session_id = ${s5}`;
    ok("locker-change: still one room, the team's group and label kept", after2.length === 1 && after2[0].space === lr2.id && after2[0].gid === gBefore && after2[0].label === cur.label, JSON.stringify(after2));

    // Closing a locker room tells a coach once, about every session moved, and not about a cancelled one.
    const s6 = await session(TAG + " A Thu early", 6 * day + 14 * H, 6 * day + 15 * H, teamA), s7 = await session(TAG + " A Thu late", 6 * day + 18 * H, 6 * day + 19 * H, teamA);
    const s8 = await session(TAG + " A Thu gone", 6 * day + 20 * H, 6 * day + 21 * H, teamA);
    await sql`update scheduled_session set status = 'cancelled' where id = ${s8}`;
    for (const [sid, a] of [[s6, 14], [s7, 18], [s8, 20]] as const) {
      await sql`insert into locker_assignment (organization_id, session_id, space_id, group_id, label, starts_at, ends_at, source)
        values (${org.id}, ${sid}, ${lr2.id}, ${teamA}, ${TAG + " A"}, ${iso(6 * day + (a - 0.5) * H)}, ${iso(6 * day + (a + 1.25) * H)}, 'manual')`;
    }
    const seen = (await inbox(coach)).length;
    await D.createClosure(admin, { spaceId: lr2.id, startsAt: at(6 * day), endsAt: at(7 * day), reason: "a leak" });
    const news = (await inbox(coach)).slice(seen);
    ok("locker-move: one message for two moved sessions", news.length === 1 && news[0].includes("Thu early") && news[0].includes("Thu late") && !news[0].includes("Thu gone"), JSON.stringify(news));

    // Calling off a closure that hasn't started removes it; ending one twice does nothing.
    const fut = await D.createClosure(admin, { spaceId: ice.id, startsAt: at(9 * day), endsAt: at(9 * day + 2 * H), reason: "maybe" });
    const futId = typeof fut === "object" ? fut.id : "";
    ok("call-off: a future closure is removed", (await D.endClosure(admin, futId)) === "ok" && (await sql`select 1 from closure where id = ${futId}`).length === 0);
    ok("call-off: and can't be ended again", (await D.endClosure(admin, futId)) === "notfound");
    const now1 = await D.createClosure(admin, { spaceId: ice.id, startsAt: new Date(Date.now() - H), endsAt: null, reason: "now" });
    const nowId = typeof now1 === "object" ? now1.id : "";
    await D.endClosure(admin, nowId);
    const [{ e1 }] = await sql<{ e1: string }[]>`select ends_at::text e1 from closure where id = ${nowId}`;
    ok("reopen: an ended closure can't be ended (or extended) again", (await D.endClosure(admin, nowId, new Date(Date.now() + day))) === "notfound"
      && (await sql<{ e: string }[]>`select ends_at::text e from closure where id = ${nowId}`)[0].e === e1);

    // A closure marks the sessions it cancelled.
    const s9 = await session(TAG + " A marked", 12 * day + 14 * H, 12 * day + 15 * H, teamA);
    const mk = await D.createClosure(admin, { spaceId: ice.id, startsAt: at(12 * day), endsAt: at(12 * day + 20 * H), reason: "marked" });
    const [{ by }] = await sql<{ by: string | null }[]>`select cancelled_by_closure_id::text by from scheduled_session where id = ${s9}`.catch(() => [{ by: "no column" }]);
    ok("closure: cancelled sessions name the closure", typeof mk === "object" && by === mk.id, String(by));

    // A double submit: two identical closures at once make one closure, one message each, and the same summary.
    const s10 = await session(TAG + " A double", 15 * day + 14 * H, 15 * day + 15 * H, teamA);
    const seenG = (await inbox(guardian)).length;
    const input = { spaceId: ice.id, startsAt: at(15 * day), endsAt: at(15 * day + 20 * H), reason: "double click" };
    const [d1, d2] = await Promise.all([D.createClosure(admin, input), D.createClosure(admin, input)]);
    const [{ n: dupes }] = await sql<{ n: number }[]>`select count(*)::int n from closure where space_id = ${ice.id} and reason = 'double click'`;
    ok("double-submit: one closure", dupes === 1, String(dupes));
    ok("double-submit: both answers say what the closure did", typeof d1 === "object" && typeof d2 === "object" && d1.id === d2.id && d1.cancelled === 1 && d2.cancelled === 1
      && d1.messaged === d2.messaged, JSON.stringify([d1, d2]));
    ok("double-submit: the guardian hears once", (await inbox(guardian)).length - seenG === 1);
    void s10;

    // A half of the rink: the panel offers it, and a closure of it shows on the rink's panel.
    const [half] = await sql<{ id: string }[]>`insert into space (organization_id, facility_id, space_type_id, name, parent_space_id)
      values (${org.id}, ${fac.id}, ${await typeId("half_rink")}, ${TAG + " ice, east half"}, ${ice.id}) returning id`;
    const pv = await D.facilityView(admin, ice.id);
    ok("half: the rink's panel offers its halves", (pv?.panel as { parts?: { id: string }[] } | undefined)?.parts?.some((x) => x.id === half.id) === true, JSON.stringify((pv?.panel as { parts?: unknown })?.parts));
    const hc = await D.createClosure(admin, { spaceId: half.id, startsAt: new Date(Date.now() - H), endsAt: new Date(Date.now() + H), reason: "nets up" });
    const pv2 = await D.facilityView(admin, ice.id);
    const shown = pv2?.panel?.closures.find((x) => typeof hc === "object" && x.id === hc.id) as { space?: string } | undefined;
    ok("half: its closure shows on the rink's panel, named", shown?.space === TAG + " ice, east half", JSON.stringify(pv2?.panel?.closures));
    if (typeof hc === "object") await D.endClosure(admin, hc.id);

    // Rinks keep their names (public skating and the schedule find them by name).
    const renamed = await D.saveLayout(admin, [{ id: ice.id, x: 0, y: 0, w: 10, h: 10, name: TAG + " ice palace" }]);
    const [{ name: iceName }] = await sql<{ name: string }[]>`select name from space where id = ${ice.id}`;
    ok("layout: a rink can't be renamed", renamed === "invalid" && iceName === TAG + " ice", `${renamed} ${iceName}`);

    // Saving a work order with only a note changes and logs only the note, and keeps a person assignee.
    if (typeof w2 === "object") {
      await sql`update work_order set assignee_person_id = ${admin} where number = ${w2.number} and organization_id = ${org.id}`;
      ok("work-order: a note-only save", (await D.updateWorkOrder(admin, w2.number, { priority: "normal", assigneeCompany: "", costCents: null, note: "Checked it" })) === "ok");
      const [last] = await sql<{ what: string; person: string | null }[]>`select a.after->>'what' what, (select assignee_person_id::text from work_order where number = ${w2.number} and organization_id = ${org.id}) person
        from audit_event a where a.action = 'facility.work_order' and a.after->>'number' = ${String(w2.number)} order by a.at desc, a.id desc limit 1`;
      ok("work-order: logs only the note and keeps the assignee", last?.what === "note added" && last.person === admin, JSON.stringify(last));
    }
  } finally {
    await cleanup();
  }
}

async function resetChecks() {
  const D = await import("../lib/facility-data");
  const { loadDemo } = await import("../lib/demo-data");
  const { listPersonas } = await import("../lib/personas");
  const [org] = await sql<{ id: string; tz: string }[]>`select id, timezone tz from organization order by created_at limit 1`;
  const [{ admin }] = await sql<{ admin: string }[]>`select ra.person_id admin from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and ra.scope_group_id is null and ra.organization_id = ${org.id} limit 1`;
  // Someone moved and renamed a room before the reset: the reset puts the drawn plan back.
  await loadDemo();
  const [snack] = await sql<{ id: string; x: number }[]>`select id, (attributes->>'x')::int x from space where organization_id = ${org.id} and name = 'Snack bar'`;
  await D.saveLayout(admin, [{ id: snack.id, x: 0, y: 0, w: 40, h: 40, name: "Facility Check cafe" }]);
  await loadDemo();
  const counts = async () => (await sql<Record<string, number>[]>`select
      (select count(*)::int from space where organization_id = ${org.id}) spaces,
      (select count(*)::int from work_order where organization_id = ${org.id}) wos,
      (select count(*)::int from closure where organization_id = ${org.id}) closures,
      (select count(*)::int from equipment_reading r join equipment e on e.id = r.equipment_id where e.organization_id = ${org.id}) readings,
      (select count(*)::int from scheduled_session where organization_id = ${org.id} and status = 'cancelled') cancelled,
      (select count(*)::int from locker_assignment where organization_id = ${org.id}) lockers`)[0];
  const first = await counts();
  const [back] = await sql<{ name: string; x: number }[]>`select name, (attributes->>'x')::int x from space where id = ${snack.id}`;
  ok("reset: a renamed, moved room is put back", back?.name === "Snack bar" && back.x === snack.x, JSON.stringify(back));
  ok("reset: no duplicate rooms", (await sql`select name from space where organization_id = ${org.id} and parent_space_id is null group by name having count(*) > 1`).length === 0);

  const view = await D.facilityView(admin);
  const state = (name: string) => view?.rooms.find((r) => r.name === name)?.state;
  ok("reset: the Zamboni room has open work", state("Zamboni room") === "work", String(state("Zamboni room")));
  ok("reset: the mechanical room is flagged (compressor 2 oil pressure low)", state("Mechanical room") === "work", String(state("Mechanical room")));
  const wos = await sql<{ number: number; title: string; status: string; priority: string; company: string | null; cost: number | null; reporter: string | null; equipment: string | null; room: string }[]>`
    select w.number, w.title, w.status, w.priority, w.assignee_company company, w.cost_cents cost, w.reporter_person_id reporter, e.name equipment, s.name room
    from work_order w join space s on s.id = w.space_id left join equipment e on e.id = w.equipment_id where w.organization_id = ${org.id} order by w.number`;
  const wo = (n: number) => wos.find((w) => w.number === n);
  ok("reset: #41 Zamboni leak, urgent, waiting on the service company", wo(41)?.title === "Zamboni: hydraulic leak" && wo(41)?.priority === "urgent" && wo(41)?.status === "waiting"
    && wo(41)?.company === "Ice equipment service" && wo(41)?.equipment === "Zamboni" && wo(41)?.room === "Zamboni room", JSON.stringify(wo(41)));
  const { personas } = await listPersonas();
  ok("reset: #42 reported by the first persona", wo(42)?.title === "Women's room sink leaking" && wo(42)?.status === "open" && wo(42)?.reporter === personas[0]?.personId, JSON.stringify(wo(42)));
  ok("reset: #40 done, $85", wo(40)?.status === "done" && wo(40)?.cost === 8500, JSON.stringify(wo(40)));

  const [c] = await sql<{ id: string; reason: string; wo: number; local: string; endsLocal: string }[]>`select c.id, c.reason, w.number wo,
      to_char(c.starts_at at time zone ${org.tz}, 'Dy HH24:MI') local, to_char(c.ends_at at time zone ${org.tz}, 'Dy HH24:MI') "endsLocal"
    from closure c join space s on s.id = c.space_id left join work_order w on w.id = c.work_order_id where c.organization_id = ${org.id} and s.name = 'Main rink' and s.parent_space_id is null`;
  ok("reset: the rink closes Saturday 9 to 5 for the Zamboni", c?.reason === "the ice resurfacer is being repaired" && c.wo === 41 && c.local === "Sat 09:00" && c.endsLocal === "Sat 17:00", JSON.stringify(c));
  const [{ open: openOnSat, cancelled: cancelledOnSat }] = await sql<{ open: number; cancelled: number }[]>`select
      count(*) filter (where s.status <> 'cancelled')::int open, count(*) filter (where s.status = 'cancelled' and s.cancelled_reason = 'the ice resurfacer is being repaired')::int cancelled
    from scheduled_session s join closure c on c.id = ${c?.id ?? null}::uuid
    join space sp on sp.id = s.space_id where (sp.id = c.space_id or sp.parent_space_id = c.space_id) and s.starts_at < c.ends_at and s.ends_at > c.starts_at`;
  ok("reset: Saturday's rink sessions are cancelled with the reason", openOnSat === 0 && cancelledOnSat > 0, `${openOnSat} open, ${cancelledOnSat} cancelled`);
  const [{ sold, voided }] = await sql<{ sold: number; voided: number }[]>`select count(*)::int sold, count(*) filter (where o.status = 'void')::int voided
    from ticket_order o join scheduled_session s on s.id = o.session_id where s.cancelled_reason = 'the ice resurfacer is being repaired'`;
  ok("reset: Saturday's tickets are refunded", sold === 0 || voided === sold, `${voided} of ${sold}`);
  console.log(`  (Saturday: ${voided} ticket orders refunded)`);
  const [{ n: told }] = await sql<{ n: number }[]>`select count(distinct c.person_id)::int n from message m join conversation c on c.id = m.conversation_id
    where c.person_id = any(${personas.map((p) => p.personId).filter(Boolean)}::uuid[]) and m.body like '%the ice resurfacer is being repaired%'`;
  ok("reset: a persona got the closure message", told > 0, String(told));
  const [{ n: lockers }] = await sql<{ n: number }[]>`select count(*)::int n from locker_assignment where organization_id = ${org.id} and starts_at > now() and starts_at < now() + interval '7 days'`;
  ok("reset: locker rooms are assigned for the next week", lockers > 0, String(lockers));
  const [z] = await sql<{ due: number }[]>`select (m.last_done_hours + m.every_hours - (select r.value from equipment_reading r where r.equipment_id = e.id and r.key = 'hours' order by taken_at desc limit 1))::float due
    from maintenance_plan m join equipment e on e.id = m.equipment_id where e.organization_id = ${org.id} and e.name = 'Zamboni'`;
  ok("reset: the Zamboni's service is 10 hours away", Math.round(z?.due ?? -1) === 10, JSON.stringify(z));

  if (c) ok("reset: the presenter calls the closure off", (await D.endClosure(admin, c.id)) === "ok");
  await loadDemo();
  ok("reset: a second reset gives the same counts", JSON.stringify(await counts()) === JSON.stringify(first), `${JSON.stringify(first)} vs ${JSON.stringify(await counts())}`);
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  if (run("rules")) await rulesChecks();
  if (run("data")) await dataChecks();
  if (run("reset")) await resetChecks();
  console.log(failed ? `${failed} failed` : "all passed");
  await sql.end();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
