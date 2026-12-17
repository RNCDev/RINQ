/**
 * Facility operations against the database: the building's rooms and plant (ensureFacility),
 * closures (cancel, refund, message, once), work orders, readings, the floor plan, and
 * a catch-up on page view for locker rooms and maintenance (no scheduler).
 * Rules are pure in lib/facility.ts.
 */
import { DEMO_RESET_LOCK } from "./locks";
import type postgres from "postgres";
import { sqlClient as sql } from "@/db/client";
import {
  affected, assignLockers, closureMessage, closureWhen, lockerMoveMessage, maintenanceDue, readingFlag, roomState, sessionWhen,
  type RoomState, type Space,
} from "./facility";
import { kp } from "./facility-plan";
import { officeMessage } from "./office";
import { can } from "./rbac";

type Tx = postgres.Sql | postgres.TransactionSql;
type Frag = postgres.PendingQuery<postgres.Row[]>;
const isId = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const GRID = { w: 625, h: 364 };
/** This client (shared with Drizzle) takes timestamps as strings. */
const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());

// ---------------------------------------------------------------------------------------------
// The building. Positions are on the floor plan's 625 × 364 grid, from the kd2 architects plan
// sets (2023 roof deck, 2024 locker room addition); `guess` marks rooms those plans don't label.

const TYPES: Record<string, string> = {
  rink: "Ice sheet", half_rink: "Half sheet", locker_room: "Locker room", snack_bar: "Snack bar", stands: "Bleachers", lobby: "Lobby",
  pro_shop: "Pro shop", rental: "Skate rental", office: "Office", restroom: "Restroom", zamboni_room: "Zamboni room",
  mechanical: "Mechanical room", lounge: "Lounge", kitchen: "Kitchen", storage: "Storage", deck: "Roof deck",
};
const SCHEDULABLE = new Set(["rink", "half_rink", "locker_room", "lounge"]);

export type RoomDef = { name: string; type: string; floor: 1 | 2; x: number; y: number; w: number; h: number; guess?: boolean; planned?: boolean; womens?: boolean; capacity?: number };
export const ROOMS: RoomDef[] = [
  // Ice level: traced from the key plan (see lib/facility-plan.ts). West to east along the south band, then the east wing north to south.
  { name: "Main rink", type: "rink", floor: 1, ...kp(178, 243, 1968, 1048) },
  { name: "Bleachers and player benches", type: "stands", floor: 1, ...kp(250, 120, 1880, 187) },
  { name: "Entrance and lobby", type: "lobby", floor: 1, ...kp(92, 1127, 307, 1325) },
  { name: "Locker room 3", type: "locker_room", floor: 1, ...kp(307, 1127, 385, 1325), guess: true },
  { name: "Locker room 4", type: "locker_room", floor: 1, ...kp(385, 1127, 515, 1325), guess: true },
  { name: "Restrooms and lift", type: "restroom", floor: 1, ...kp(565, 1127, 655, 1325) },
  { name: "Pro shop", type: "pro_shop", floor: 1, ...kp(655, 1127, 965, 1325) },
  { name: "Snack bar", type: "snack_bar", floor: 1, ...kp(965, 1127, 1325, 1325), guess: true },
  { name: "Skate rental", type: "rental", floor: 1, ...kp(1325, 1127, 1445, 1325), guess: true },
  { name: "Men's room", type: "restroom", floor: 1, ...kp(1445, 1127, 1535, 1226) },
  { name: "Women's room", type: "restroom", floor: 1, ...kp(1445, 1226, 1535, 1325) },
  { name: "Women's locker room 1", type: "locker_room", floor: 1, ...kp(1578, 1127, 1662, 1325), guess: true, womens: true },
  { name: "Women's locker room 2", type: "locker_room", floor: 1, ...kp(1662, 1127, 1755, 1325), guess: true, womens: true },
  { name: "Operations office", type: "office", floor: 1, ...kp(1755, 1127, 1915, 1325), guess: true },
  // East wing, by the traced walls; the 2024 sheet gives the order (club room, restroom and showers, 106, 107, Zamboni).
  { name: "Club locker room", type: "locker_room", floor: 1, ...kp(2040, 144, 2230, 479), planned: true },
  { name: "Showers", type: "restroom", floor: 1, ...kp(2040, 479, 2230, 599) },
  { name: "Locker room 106", type: "locker_room", floor: 1, ...kp(2040, 599, 2230, 723), capacity: 25 },
  { name: "Locker room 107", type: "locker_room", floor: 1, ...kp(2040, 723, 2230, 890), capacity: 25 },
  { name: "Zamboni room", type: "zamboni_room", floor: 1, ...kp(2040, 890, 2320, 1046) },
  { name: "Mechanical room", type: "mechanical", floor: 1, ...kp(2040, 1168, 2255, 1312), guess: true },
  // Second floor: plan units, read off the traced second floor (public/facility/second-floor.svg).
  { name: "Accessible WC 201", type: "restroom", floor: 2, x: 127, y: 342, w: 28, h: 17 },
  { name: "Storage 203", type: "storage", floor: 2, x: 156, y: 338, w: 31, h: 21 },
  { name: "Kitchen", type: "kitchen", floor: 2, x: 137, y: 286, w: 50, h: 36, guess: true },
  { name: "Lounge 206", type: "lounge", floor: 2, x: 187, y: 286, w: 176, h: 73, capacity: 80 },
  { name: "Storage 208", type: "storage", floor: 2, x: 363, y: 287, w: 39, h: 41 },
  { name: "Roof deck", type: "deck", floor: 2, x: 433, y: 286, w: 109, h: 53, planned: true },
];

type Readings = Record<string, { label: string; unit: string; min: number; max: number }>;
const EQUIPMENT: { name: string; kind: string; room: string; readings: Readings }[] = [
  { name: "Zamboni", kind: "resurfacer", room: "Zamboni room", readings: { hours: { label: "Engine hours", unit: "h", min: 0, max: 100000 } } },
  { name: "Compressor 1", kind: "compressor", room: "Mechanical room", readings: {
    brine_supply: { label: "Brine supply", unit: "°F", min: 14, max: 18 }, brine_return: { label: "Brine return", unit: "°F", min: 16, max: 21 },
    oil: { label: "Oil pressure", unit: "psi", min: 30, max: 60 }, ice: { label: "Ice surface", unit: "°F", min: 22, max: 26 } } },
  { name: "Compressor 2", kind: "compressor", room: "Mechanical room", readings: {
    brine_supply: { label: "Brine supply", unit: "°F", min: 14, max: 18 }, brine_return: { label: "Brine return", unit: "°F", min: 16, max: 21 },
    oil: { label: "Oil pressure", unit: "psi", min: 30, max: 60 } } },
];
const PLANS = [
  { equipment: "Zamboni", title: "Zamboni service", everyHours: 200, everyDays: null, lastDaysAgo: 30 },
  { equipment: "Compressor 1", title: "Annual refrigeration service", everyHours: null, everyDays: 365, lastDaysAgo: 270 },
];

/**
 * Creates the building's rooms, equipment and maintenance plans where missing. Never moves a room that has a position,
 * unless `restore` (the demo reset): then every drawn room goes back to its place and name. Rooms carry their
 * original name as attributes.key, so one renamed in Edit layout is still found.
 */
export async function ensureFacility(org: string, opts: { restore?: boolean } = {}): Promise<void> {
  if (!isId(org)) return;
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`facility-setup:${org}`}))`;
    const [fac] = await tx<{ id: string }[]>`select id from facility where organization_id = ${org} order by created_at limit 1`;
    if (!fac) return;
    for (const [key, name] of Object.entries(TYPES)) {
      await tx`insert into space_type (organization_id, key, name, schedulable) values (${org}, ${key}, ${name}, ${SCHEDULABLE.has(key)}) on conflict do nothing`;
    }
    // The seed's "Locker room A" is room 106 on the plans.
    await tx`update space set name = 'Locker room 106' where organization_id = ${org} and name = 'Locker room A'
      and not exists (select 1 from space where organization_id = ${org} and name = 'Locker room 106')`;
    for (const r of ROOMS) {
      const pos = { key: r.name, floor: r.floor, x: r.x, y: r.y, w: r.w, h: r.h, guess: !!r.guess, planned: !!r.planned, ...(r.womens ? { womens: true } : {}) };
      const [have] = await tx<{ id: string; drawn: boolean; keyed: boolean }[]>`select id, (coalesce(attributes, '{}'::jsonb) ? 'x') as drawn, (attributes->>'key' is not null) as keyed from space
        where organization_id = ${org} and parent_space_id is null and (attributes->>'key' = ${r.name} or (name = ${r.name} and attributes->>'key' is null))
        order by (attributes->>'key' is not null) desc limit 1`;
      if (have) {
        if (opts.restore) await tx`update space set name = ${r.name}, attributes = coalesce(attributes, '{}'::jsonb) || ${JSON.stringify(pos)}::jsonb where id = ${have.id}`;
        else if (!have.drawn) await tx`update space set attributes = coalesce(attributes, '{}'::jsonb) || ${JSON.stringify(pos)}::jsonb where id = ${have.id}`;
        else if (!have.keyed) await tx`update space set attributes = attributes || ${JSON.stringify({ key: r.name })}::jsonb where id = ${have.id}`;
        continue;
      }
      await tx`insert into space (organization_id, facility_id, space_type_id, name, capacity, attributes)
        select ${org}, ${fac.id}, id, ${r.name}, ${r.capacity ?? null}, ${JSON.stringify(pos)}::jsonb from space_type where organization_id = ${org} and key = ${r.type}`;
    }
    for (const e of EQUIPMENT) {
      await tx`insert into equipment (organization_id, space_id, name, kind, readings)
        select ${org}, id, ${e.name}, ${e.kind}, ${JSON.stringify(e.readings)}::jsonb from space where organization_id = ${org} and name = ${e.room} limit 1
        on conflict do nothing`;
    }
    for (const p of PLANS) {
      await tx`insert into maintenance_plan (organization_id, equipment_id, title, every_days, every_hours, last_done_at, last_done_hours)
        select ${org}, e.id, ${p.title}, ${p.everyDays}, ${p.everyHours}, now() - make_interval(days => ${p.lastDaysAgo}), ${p.everyHours ? 0 : null}
        from equipment e where e.organization_id = ${org} and e.name = ${p.equipment}
          and not exists (select 1 from maintenance_plan m where m.equipment_id = e.id and m.title = ${p.title})`;
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Shared pieces.

/** SQL: true unless a closure covers this space (itself, its parent, or a closed half of it) in the window. */
export const notClosed = (space: Frag, starts: Frag, ends: Frag, q: Tx = sql) => q`not exists (
  select 1 from closure c where (c.space_id = ${space}
      or c.space_id = (select parent_space_id from space where id = ${space})
      or exists (select 1 from space h where h.id = c.space_id and h.parent_space_id = ${space}))
    and c.starts_at < ${ends} and (c.ends_at is null or c.ends_at > ${starts}))`;

const orgOf = async (personId: string) => (await sql<{ org: string; tz: string }[]>`
  select p.organization_id org, o.timezone tz from person p join organization o on o.id = p.organization_id where p.id = ${personId}`)[0] ?? null;

const loadSpaces = async (tx: Tx, org: string) => (await tx<(Space & { planned: boolean })[]>`
  select s.id, s.parent_space_id as "parentId", s.name, t.key as type, coalesce((s.attributes->>'womens')::boolean, false) as womens,
    coalesce((s.attributes->>'planned')::boolean, false) as planned
  from space s join space_type t on t.id = s.space_type_id where s.organization_id = ${org}`).map((r) => ({ ...r }));

const audit = (tx: Tx, org: string, actor: string | null, action: string, entity: string, entityId: string, after: Record<string, unknown>) =>
  tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
    values (${org}, ${actor}, ${action}, ${entity}, ${entityId}, null, ${JSON.stringify(after)}::jsonb)`;

async function nextNumber(tx: Tx, org: string): Promise<number> {
  await tx`select pg_advisory_xact_lock(hashtext(${`work-order:${org}`}))`;
  const [{ n }] = await tx<{ n: number }[]>`select coalesce(max(number), 0)::int + 1 as n from work_order where organization_id = ${org}`;
  return n;
}

/** Coaches and managers of a group: active role assignments scoped to it whose role can run a team. */
const coachesOf = async (tx: Tx, groupId: string) => (await tx<{ id: string }[]>`
  select distinct ra.person_id id from role_assignment ra join role_permission rp on rp.role_type_id = ra.role_type_id and rp.permission = 'team.manage'
  where ra.scope_group_id = ${groupId} and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)`).map((r) => r.id);

/** Gives free locker rooms to sessions in the window that have none. */
async function lockerCatchUp(tx: Tx, org: string, from: Date, to: Date) {
  const spaces = await loadSpaces(tx, org);
  const rooms = spaces.filter((s) => s.type === "locker_room" && !s.planned);
  const ice = spaces.filter((s) => s.type === "rink" || s.type === "half_rink").map((s) => s.id);
  if (!rooms.length || !ice.length) return;
  const sessions = await tx<{ id: string; startsAt: Date; endsAt: Date; kind: string | null; title: string; groups: { id: string; name: string }[] | null }[]>`
    select s.id, s.starts_at as "startsAt", s.ends_at as "endsAt", a.kind::text as kind, s.title,
      (select json_agg(json_build_object('id', g.id, 'name', g.name) order by g.name) from person_group g
        where g.id in (select group_id from session_eligible_group where session_id = s.id
          union select group_id from allocation_owner where allocation_id = s.allocation_id and group_id is not null)) as groups
    from scheduled_session s left join allocation a on a.id = s.allocation_id
    where s.organization_id = ${org} and s.space_id = any(${ice}::uuid[]) and s.status <> 'cancelled'
      and s.starts_at >= ${iso(from)} and s.starts_at < ${iso(to)}
      and not exists (select 1 from locker_assignment l where l.session_id = s.id)`;
  if (!sessions.length) return;
  const taken = [
    ...await tx<{ spaceId: string; startsAt: Date; endsAt: Date }[]>`select space_id as "spaceId", starts_at as "startsAt", ends_at as "endsAt"
      from locker_assignment where organization_id = ${org} and ends_at > ${iso(new Date(from.getTime() - 3600000))} and starts_at < ${iso(new Date(to.getTime() + 3600000))}`,
    ...await tx<{ spaceId: string; startsAt: Date; endsAt: Date }[]>`select space_id as "spaceId", starts_at as "startsAt", coalesce(ends_at, 'infinity'::timestamptz) as "endsAt"
      from closure where organization_id = ${org} and space_id = any(${rooms.map((r) => r.id)}::uuid[]) and (ends_at is null or ends_at > ${iso(from)})`,
  ].map((t) => ({ ...t, startsAt: new Date(t.startsAt), endsAt: new Date(t.endsAt) }));
  const made = assignLockers(sessions.map((s) => ({ id: s.id, startsAt: new Date(s.startsAt), endsAt: new Date(s.endsAt), kind: s.kind ?? "program", title: s.title, groups: s.groups ?? [] })), rooms, taken);
  for (const m of made) {
    await tx`insert into locker_assignment (organization_id, session_id, space_id, group_id, label, starts_at, ends_at, source)
      values (${org}, ${m.sessionId}, ${m.spaceId}, ${m.groupId}, ${m.label}, ${iso(m.startsAt)}, ${iso(m.endsAt)}, 'auto') on conflict do nothing`;
  }
}

const latestHours = async (tx: Tx, equipmentId: string) => {
  const [r] = await tx<{ v: string }[]>`select value v from equipment_reading where equipment_id = ${equipmentId} and key = 'hours' order by taken_at desc limit 1`;
  return r ? Number(r.v) : null;
};

/** Locker rooms for the next 14 days, and a work order for each maintenance plan that has come due. One org at a time. */
/** With `ifFree`, skip when another request holds the lock instead of waiting (see catchUp in billing-data.ts). */
export async function facilityCatchUp(org: string, { ifFree = false }: { ifFree?: boolean } = {}): Promise<void> {
  if (!isId(org)) return;
  await sql.begin(async (tx) => {
    await tx`set local lock_timeout = '10s'`;
    if (ifFree) {
      const [{ ok }] = await tx<{ ok: boolean }[]>`select pg_try_advisory_xact_lock_shared(hashtext(${DEMO_RESET_LOCK}))
        and pg_try_advisory_xact_lock(hashtext(${`facility:${org}`})) as ok`;
      if (!ok) return;
    } else await tx`select pg_advisory_xact_lock(hashtext(${`facility:${org}`}))`;
    const now = new Date();
    await lockerCatchUp(tx, org, now, new Date(now.getTime() + 14 * 86400000));
    const plans = await tx<{ id: string; title: string; equipmentId: string; spaceId: string; everyDays: number | null; everyHours: number | null; lastDoneAt: Date; lastDoneHours: string | null }[]>`
      select m.id, m.title, m.equipment_id as "equipmentId", e.space_id as "spaceId", m.every_days as "everyDays", m.every_hours as "everyHours",
        m.last_done_at as "lastDoneAt", m.last_done_hours as "lastDoneHours"
      from maintenance_plan m join equipment e on e.id = m.equipment_id
      where m.organization_id = ${org}
        and not exists (select 1 from work_order w where w.maintenance_plan_id = m.id and w.status not in ('done', 'cancelled'))`;
    for (const p of plans) {
      const hours = p.everyHours ? await latestHours(tx, p.equipmentId) : null;
      if (!maintenanceDue({ everyDays: p.everyDays, everyHours: p.everyHours, lastDoneAt: new Date(p.lastDoneAt), lastDoneHours: p.lastDoneHours === null ? null : Number(p.lastDoneHours) }, now, hours)) continue;
      const number = await nextNumber(tx, org);
      const [w] = await tx<{ id: string }[]>`insert into work_order (organization_id, number, space_id, equipment_id, maintenance_plan_id, title, description, priority)
        values (${org}, ${number}, ${p.spaceId}, ${p.equipmentId}, ${p.id}, ${p.title}, 'Scheduled maintenance is due.', 'normal') returning id`;
      await audit(tx, org, null, "facility.work_order", "work_order", w.id, { number, what: `opened for scheduled maintenance: ${p.title}` });
    }
  });
}

/** For page views: catch up if no one else is, and never let a failure here break the page. */
export async function facilityCatchUpFor(personId: string): Promise<void> {
  if (!isId(personId)) return;
  try {
    const o = await orgOf(personId);
    if (o) await facilityCatchUp(o.org, { ifFree: true });
  } catch (e) {
    console.error("facility catch-up failed", e);
  }
}

// ---------------------------------------------------------------------------------------------
// Closures.

/** The club's time zone, for reading the closure form's wall times. */
export async function clubZone(personId: string): Promise<string | null> {
  if (!isId(personId)) return null;
  return (await orgOf(personId))?.tz ?? null;
}

export type ClosureInput = { spaceId: string; startsAt: Date; endsAt: Date | null; reason: string; workOrderNumber?: number };

/**
 * What a closure would do, without doing it: the sessions it would cancel (soonest first) and how many ticket
 * orders it would refund. Reads only; the same rules as createClosure.
 */
export async function previewClosure(viewerId: string, input: Omit<ClosureInput, "reason" | "workOrderNumber">):
  Promise<{ space: string; sessions: { title: string; when: string }[]; tickets: number } | "notfound" | "invalid"> {
  if (!isId(viewerId) || !(await can(viewerId, "facility.manage"))) return "notfound";
  const o = await orgOf(viewerId);
  if (!o || !isId(input.spaceId)) return "notfound";
  const startsAt = new Date(input.startsAt), endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (isNaN(startsAt.getTime()) || (endsAt && (isNaN(endsAt.getTime()) || endsAt <= startsAt))) return "invalid";
  const spaces = await loadSpaces(sql, o.org);
  const space = spaces.find((s) => s.id === input.spaceId);
  if (!space) return "notfound";
  const now = new Date();
  const candidates = await sql<{ id: string; spaceId: string; startsAt: Date; endsAt: Date; status: string; title: string }[]>`
    select id, space_id as "spaceId", starts_at as "startsAt", ends_at as "endsAt", status::text as status, title
    from scheduled_session where organization_id = ${o.org} and status <> 'cancelled' and ends_at > ${iso(now)} and ends_at > ${iso(startsAt)}
      and (${iso(endsAt)}::timestamptz is null or starts_at < ${iso(endsAt)})`;
  const hit = affected(spaces, candidates.map((s) => ({ ...s, startsAt: new Date(s.startsAt), endsAt: new Date(s.endsAt), groups: [] })), { spaceId: space.id, startsAt, endsAt }, now)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const ids = hit.map((s) => s.id);
  const [{ n }] = ids.length
    ? await sql<{ n: number }[]>`select count(*)::int n from ticket_order where session_id = any(${ids}::uuid[]) and status = 'valid'`
    : [{ n: 0 }];
  const title = new Map(candidates.map((s) => [s.id, s.title]));
  return { space: space.name, sessions: hit.map((s) => ({ title: title.get(s.id) ?? "", when: sessionWhen(s.startsAt, s.endsAt, o.tz) })), tickets: n };
}

/**
 * Closes a space: in one transaction, cancels the sessions it covers (with the reason), voids their unused
 * tickets (a void is a refund), frees their locker rooms, moves locker room assignments off a closed locker
 * room, and sends each person affected one Club office message.
 */
export async function createClosure(viewerId: string, input: ClosureInput): Promise<{ id: string; cancelled: number; refunded: number; messaged: number } | "notfound" | "invalid"> {
  if (!isId(viewerId) || !(await can(viewerId, "facility.manage"))) return "notfound";
  const o = await orgOf(viewerId);
  if (!o || !isId(input.spaceId)) return "notfound";
  const reason = (input.reason ?? "").trim();
  const startsAt = new Date(input.startsAt), endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (!reason || reason.length > 200 || isNaN(startsAt.getTime()) || (endsAt && (isNaN(endsAt.getTime()) || endsAt <= startsAt))) return "invalid";
  return sql.begin(async (tx) => {
    // One closure at a time per club, and never alongside a catch-up (which hands out locker rooms).
    await tx`set local lock_timeout = '10s'`;
    await tx`select pg_advisory_xact_lock(hashtext(${`facility:${o.org}`}))`;
    const spaces = await loadSpaces(tx, o.org);
    const space = spaces.find((s) => s.id === input.spaceId);
    if (!space) return "notfound" as const;
    // A double submit: the same closure again answers with what the first one did.
    const [same] = await tx<{ id: string; after: { cancelled?: number; refunded?: number; messaged?: number } | null }[]>`
      select c.id, (select a.after from audit_event a where a.entity = 'closure' and a.entity_id = c.id and a.action = 'facility.closure' limit 1) as after
      from closure c where c.space_id = ${space.id} and c.starts_at = ${iso(startsAt)} and c.ends_at is not distinct from ${iso(endsAt)}::timestamptz
        and c.reason = ${reason} and c.created_at > now() - interval '10 minutes' limit 1`;
    if (same) return { id: same.id, cancelled: same.after?.cancelled ?? 0, refunded: same.after?.refunded ?? 0, messaged: same.after?.messaged ?? 0 };
    let workOrderId: string | null = null;
    if (input.workOrderNumber !== undefined) {
      const [w] = await tx<{ id: string }[]>`select id from work_order where organization_id = ${o.org} and number = ${input.workOrderNumber}`;
      if (!w) return "invalid" as const;
      workOrderId = w.id;
    }
    const [c] = await tx<{ id: string }[]>`insert into closure (organization_id, space_id, starts_at, ends_at, reason, work_order_id, created_by_person_id)
      values (${o.org}, ${space.id}, ${iso(startsAt)}, ${iso(endsAt)}, ${reason}, ${workOrderId}, ${viewerId}) returning id`;
    const now = new Date();
    const candidates = await tx<{ id: string; spaceId: string; startsAt: Date; endsAt: Date; status: string; title: string; allocationId: string | null }[]>`
      select id, space_id as "spaceId", starts_at as "startsAt", ends_at as "endsAt", status::text as status, title, allocation_id as "allocationId"
      from scheduled_session where organization_id = ${o.org} and status <> 'cancelled' and ends_at > ${iso(now)} and ends_at > ${iso(startsAt)}
        and (${iso(endsAt)}::timestamptz is null or starts_at < ${iso(endsAt)})`;
    const hit = affected(spaces, candidates.map((s) => ({ ...s, startsAt: new Date(s.startsAt), endsAt: new Date(s.endsAt), groups: [] })), { spaceId: space.id, startsAt, endsAt }, now);
    const byId = new Map(candidates.map((s) => [s.id, s]));
    const tell = new Map<string, { title: string; when: string; refundCents: number | null }[]>();
    const add = (person: string, item: { title: string; when: string; refundCents: number | null }) => {
      const list = tell.get(person) ?? [];
      const same = list.find((x) => x.title === item.title && x.when === item.when);
      if (same) same.refundCents = (same.refundCents ?? 0) + (item.refundCents ?? 0) || null;
      else list.push(item);
      tell.set(person, list);
    };
    let refunded = 0;
    for (const h of hit) {
      const s = byId.get(h.id)!;
      const when = sessionWhen(new Date(s.startsAt), new Date(s.endsAt), o.tz);
      await tx`update scheduled_session set status = 'cancelled', cancelled_reason = ${reason}, cancelled_by_closure_id = ${c.id} where id = ${s.id} and status <> 'cancelled'`;
      await tx`delete from locker_assignment where session_id = ${s.id}`;
      const voided = await tx<{ buyer: string | null; cents: number }[]>`update ticket_order set status = 'void', voided_at = now(), voided_by_person_id = ${viewerId}
        where session_id = ${s.id} and status = 'valid' returning buyer_person_id as buyer, total_cents as cents`;
      refunded += voided.length;
      for (const v of voided) if (v.buyer) add(v.buyer, { title: s.title, when, refundCents: v.cents || null });
      const people = await tx<{ id: string }[]>`
        with members as (
          select gm.person_id from group_member gm
          where gm.group_id in (select group_id from session_eligible_group where session_id = ${s.id}
            union select group_id from allocation_owner where allocation_id = ${s.allocationId} and group_id is not null)
            and (gm.ends_on is null or gm.ends_on >= current_date)
          union select person_id from session_participant where session_id = ${s.id} and status in ('signed_up', 'waitlisted', 'checked_in'))
        select person_id id from members
        union select g.guardian_person_id from guardianship g join members m on m.person_id = g.minor_person_id
          where g.ended_at is null and g.receives_messages`;
      for (const p of people) add(p.id, { title: s.title, when, refundCents: null });
    }
    const when = closureWhen(startsAt, endsAt, o.tz);
    for (const [person, sessions] of tell) await officeMessage(tx, o.org, person, closureMessage({ space: space.name, when, reason, sessions }));

    // A closed locker room: move its assignments in the window to a free room, and tell the coaches.
    if (space.type === "locker_room") {
      const moving = await tx<{ id: string; sessionId: string; groupId: string | null; label: string; startsAt: Date; endsAt: Date; title: string; sStart: Date; sEnd: Date }[]>`
        select l.id, l.session_id as "sessionId", l.group_id as "groupId", l.label, l.starts_at as "startsAt", l.ends_at as "endsAt",
          s.title, s.starts_at as "sStart", s.ends_at as "sEnd"
        from locker_assignment l join scheduled_session s on s.id = l.session_id
        where l.space_id = ${space.id} and l.ends_at > ${iso(startsAt)} and (${iso(endsAt)}::timestamptz is null or l.starts_at < ${iso(endsAt)})
          and s.status <> 'cancelled' and s.ends_at > ${iso(now)} order by l.starts_at`;
      const rooms = spaces.filter((s) => s.type === "locker_room" && !s.planned && s.id !== space.id);
      const coachLines = new Map<string, string[]>();
      for (const m of moving) {
        const taken = (await tx<{ spaceId: string; startsAt: Date; endsAt: Date }[]>`
          select space_id as "spaceId", starts_at as "startsAt", ends_at as "endsAt" from locker_assignment
          where organization_id = ${o.org} and id <> ${m.id} and ends_at > ${iso(m.startsAt)} and starts_at < ${iso(m.endsAt)}
          union all select space_id, starts_at, coalesce(ends_at, 'infinity'::timestamptz) from closure
          where organization_id = ${o.org} and starts_at < ${iso(m.endsAt)} and (ends_at is null or ends_at > ${iso(m.startsAt)})`)
          .map((t) => ({ ...t, startsAt: new Date(t.startsAt), endsAt: new Date(t.endsAt) }));
        const [to] = assignLockers([{ id: m.sessionId, startsAt: new Date(m.sStart), endsAt: new Date(m.sEnd), kind: "program", groups: [{ id: m.groupId ?? "", name: m.label }] }], rooms, taken);
        if (to) await tx`update locker_assignment set space_id = ${to.spaceId}, source = 'manual' where id = ${m.id}`;
        else await tx`delete from locker_assignment where id = ${m.id}`;
        const toName = to ? spaces.find((r) => r.id === to.spaceId)!.name : null;
        const text = lockerMoveMessage({ session: `${m.title}, ${sessionWhen(new Date(m.sStart), new Date(m.sEnd), o.tz)}`, from: space.name, to: toName });
        if (m.groupId) for (const coach of await coachesOf(tx, m.groupId)) coachLines.set(coach, [...(coachLines.get(coach) ?? []), text]);
      }
      // One message per coach, however many sessions moved.
      for (const [coach, lines] of coachLines) await officeMessage(tx, o.org, coach, lines.join("\n"));
    }
    await audit(tx, o.org, viewerId, "facility.closure", "closure", c.id, { space: space.name, when, reason, cancelled: hit.length, refunded, messaged: tell.size });
    return { id: c.id, cancelled: hit.length, refunded, messaged: tell.size };
  });
}

/**
 * Ends a closure (reopens the space) or, if it hasn't started, calls it off (removes it). Sessions it cancelled
 * stay cancelled. A closure that has already ended can't be ended again.
 */
export async function endClosure(viewerId: string, closureId: string, at: Date = new Date()): Promise<"ok" | "notfound"> {
  if (!isId(viewerId) || !isId(closureId) || !(await can(viewerId, "facility.manage"))) return "notfound";
  const o = await orgOf(viewerId);
  if (!o) return "notfound";
  const when = iso(new Date(at));
  return sql.begin(async (tx) => {
    const [c] = await tx<{ id: string; space: string; future: boolean; over: boolean }[]>`select c.id, s.name as space, c.starts_at > ${when} as future,
        (c.ends_at is not null and c.ends_at <= ${when}) as over
      from closure c join space s on s.id = c.space_id where c.id = ${closureId} and c.organization_id = ${o.org} for update of c`;
    if (!c || c.over) return "notfound" as const;
    if (c.future) await tx`delete from closure where id = ${c.id}`;
    else await tx`update closure set ends_at = greatest(${when}::timestamptz, starts_at + interval '1 minute'), ended_by_person_id = ${viewerId} where id = ${c.id}`;
    await audit(tx, o.org, viewerId, "facility.closure_end", "closure", c.id, { space: c.space, ...(c.future ? { calledOff: true } : {}) });
    return "ok" as const;
  });
}

// ---------------------------------------------------------------------------------------------
// Work orders.

const STATUSES = ["open", "assigned", "waiting", "done", "cancelled"] as const;
const PRIORITIES = ["low", "normal", "urgent"] as const;
export type WorkOrderRow = { number: number; title: string; status: string; priority: string; space: string; spaceId: string; equipment: string | null;
  assignee: string | null; reporter: string | null; costCents: number | null; createdAt: Date; updatedAt: Date };

const WO_COLS = sql`w.number, w.title, w.status, w.priority, s.name as space, s.id as "spaceId", e.name as equipment,
  coalesce(nullif(concat_ws(' ', ap.first_name, ap.last_name), ''), w.assignee_company) as assignee,
  nullif(concat_ws(' ', rp.first_name, rp.last_name), '') as reporter, w.cost_cents as "costCents", w.created_at as "createdAt", w.updated_at as "updatedAt"`;
const WO_FROM = sql`work_order w join space s on s.id = w.space_id left join equipment e on e.id = w.equipment_id
  left join person ap on ap.id = w.assignee_person_id left join person rp on rp.id = w.reporter_person_id`;
const WO_ORDER = sql`order by (w.status in ('done', 'cancelled')), (w.priority = 'urgent') desc, w.number desc`;

export async function reportProblem(viewerId: string, input: { spaceId: string; title: string; description: string }): Promise<{ number: number } | "invalid" | "notfound"> {
  if (!isId(viewerId)) return "notfound";
  const o = await orgOf(viewerId);
  if (!o) return "notfound";
  const title = (input.title ?? "").trim(), description = (input.description ?? "").trim();
  if (!title || title.length > 120 || description.length > 2000 || !isId(input.spaceId)) return "invalid";
  return sql.begin(async (tx) => {
    const [space] = await tx<{ id: string }[]>`select id from space where id = ${input.spaceId} and organization_id = ${o.org}`;
    if (!space) return "invalid" as const;
    const number = await nextNumber(tx, o.org);
    const [w] = await tx<{ id: string }[]>`insert into work_order (organization_id, number, space_id, title, description, reporter_person_id)
      values (${o.org}, ${number}, ${space.id}, ${title}, ${description}, ${viewerId}) returning id`;
    await audit(tx, o.org, viewerId, "facility.work_order", "work_order", w.id, { number, what: `reported: ${title}` });
    return { number };
  });
}

export async function workOrders(viewerId: string): Promise<WorkOrderRow[] | null> {
  if (!isId(viewerId) || !(await can(viewerId, "facility.manage"))) return null;
  const o = await orgOf(viewerId);
  if (!o) return null;
  return [...await sql<WorkOrderRow[]>`select ${WO_COLS} from ${WO_FROM} where w.organization_id = ${o.org} ${WO_ORDER}`];
}

export async function myReports(personId: string): Promise<WorkOrderRow[]> {
  if (!isId(personId)) return [];
  return [...await sql<WorkOrderRow[]>`select ${WO_COLS} from ${WO_FROM} where w.reporter_person_id = ${personId} ${WO_ORDER}`];
}

export type WorkOrderDetail = WorkOrderRow & { description: string; canManage: boolean; tz: string; notes: { by: string | null; body: string; at: Date }[];
  closures: { id: string; when: string; reason: string; open: boolean }[] };

/** One work order, for staff who manage the facility or the person who reported it. */
export async function workOrder(viewerId: string, number: number): Promise<WorkOrderDetail | null> {
  if (!isId(viewerId) || !Number.isInteger(number)) return null;
  const o = await orgOf(viewerId);
  if (!o) return null;
  const canManage = await can(viewerId, "facility.manage");
  const [w] = await sql<(WorkOrderRow & { id: string; description: string; reporterId: string | null })[]>`
    select w.id, w.description, w.reporter_person_id as "reporterId", ${WO_COLS} from ${WO_FROM} where w.organization_id = ${o.org} and w.number = ${number}`;
  if (!w || (!canManage && w.reporterId !== viewerId)) return null;
  const notes = await sql<{ by: string | null; body: string; at: Date }[]>`select nullif(concat_ws(' ', p.first_name, p.last_name), '') as by, n.body, n.created_at as at
    from work_order_note n left join person p on p.id = n.author_person_id where n.work_order_id = ${w.id} order by n.created_at`;
  const closures = (await sql<{ id: string; startsAt: Date; endsAt: Date | null; reason: string }[]>`select id, starts_at as "startsAt", ends_at as "endsAt", reason
    from closure where work_order_id = ${w.id} order by starts_at`).map((c) => ({ id: c.id, reason: c.reason, when: closureWhen(new Date(c.startsAt), c.endsAt ? new Date(c.endsAt) : null, o.tz),
      open: !c.endsAt || new Date(c.endsAt) > new Date() }));
  const { id: _id, reporterId: _r, ...row } = w;
  return { ...row, canManage, tz: o.tz, notes: [...notes], closures };
}

export type WorkOrderChange = { status?: string; priority?: string; assigneePersonId?: string | null; assigneeCompany?: string | null; costCents?: number | null; note?: string };

export async function updateWorkOrder(viewerId: string, number: number, change: WorkOrderChange): Promise<"ok" | "notfound" | "invalid"> {
  if (!isId(viewerId) || !(await can(viewerId, "facility.manage"))) return "notfound";
  const o = await orgOf(viewerId);
  if (!o || !Number.isInteger(number)) return "notfound";
  if (change.status !== undefined && !(STATUSES as readonly string[]).includes(change.status)) return "invalid";
  if (change.priority !== undefined && !(PRIORITIES as readonly string[]).includes(change.priority)) return "invalid";
  if (change.costCents !== undefined && change.costCents !== null && (!Number.isInteger(change.costCents) || change.costCents < 0 || change.costCents > 100_000_000)) return "invalid";
  if (change.assigneePersonId && !isId(change.assigneePersonId)) return "invalid";
  const company = change.assigneeCompany === undefined ? undefined : (change.assigneeCompany ?? "").trim().slice(0, 120) || null;
  const note = (change.note ?? "").trim();
  if (note.length > 2000) return "invalid";
  return sql.begin(async (tx) => {
    const [w] = await tx<{ id: string; title: string; status: string; reporter: string | null; planId: string | null; equipmentId: string | null;
      priority: string; company: string | null; person: string | null; cost: number | null }[]>`
      select id, title, status, reporter_person_id as reporter, maintenance_plan_id as "planId", equipment_id as "equipmentId",
        priority, assignee_company as company, assignee_person_id as person, cost_cents as cost
      from work_order where organization_id = ${o.org} and number = ${number} for update`;
    if (!w) return "notfound" as const;
    if (change.assigneePersonId) {
      const [p] = await tx`select 1 from person where id = ${change.assigneePersonId} and organization_id = ${o.org}`;
      if (!p) return "invalid" as const;
    }
    const what: string[] = [];
    if (change.status !== undefined && change.status !== w.status) {
      await tx`update work_order set status = ${change.status}, done_at = ${change.status === "done" ? tx`now()` : null} where id = ${w.id}`;
      what.push(`marked ${change.status === "waiting" ? "waiting on parts" : change.status}`);
      if (change.status === "done") {
        if (w.reporter) await officeMessage(tx, o.org, w.reporter, `Work order #${number} (${w.title}) is done. Thanks for reporting it.`);
      }
      // Done or skipped (cancelled), the plan's clock starts again from now.
      if ((change.status === "done" || change.status === "cancelled") && w.planId) {
        await tx`update maintenance_plan set last_done_at = now(), last_done_hours = ${w.equipmentId ? await latestHours(tx, w.equipmentId) : null} where id = ${w.planId}`;
      }
    }
    if (change.priority !== undefined && change.priority !== w.priority) { await tx`update work_order set priority = ${change.priority} where id = ${w.id}`; what.push(`priority ${change.priority}`); }
    // A form posts every field: change (and log) only the ones that differ.
    const personChanged = change.assigneePersonId !== undefined && change.assigneePersonId !== w.person;
    const companyChanged = company !== undefined && company !== w.company;
    if (personChanged || companyChanged) {
      const person = personChanged ? change.assigneePersonId ?? null : company ? null : w.person;
      await tx`update work_order set assignee_person_id = ${person}, assignee_company = ${companyChanged ? company ?? null : w.company} where id = ${w.id}`;
      const [who] = await tx<{ n: string | null }[]>`select coalesce(nullif(concat_ws(' ', p.first_name, p.last_name), ''), ${companyChanged ? company ?? null : w.company}) as n from (select 1) x
        left join person p on p.id = ${person}`;
      what.push(who?.n ? `assigned to ${who.n}` : "unassigned");
    }
    if (change.costCents !== undefined && change.costCents !== w.cost) { await tx`update work_order set cost_cents = ${change.costCents} where id = ${w.id}`; what.push("cost updated"); }
    if (note) { await tx`insert into work_order_note (organization_id, work_order_id, author_person_id, body) values (${o.org}, ${w.id}, ${viewerId}, ${note})`; what.push("note added"); }
    if (!what.length) return "ok" as const;
    await tx`update work_order set updated_at = now() where id = ${w.id}`;
    await audit(tx, o.org, viewerId, "facility.work_order", "work_order", w.id, { number, what: what.join(", ") });
    return "ok" as const;
  });
}

// ---------------------------------------------------------------------------------------------
// Readings, layout, locker rooms.

export async function logReading(viewerId: string, equipmentId: string, key: string, value: number): Promise<"ok" | "notfound" | "invalid"> {
  if (!isId(viewerId) || !isId(equipmentId) || !(await can(viewerId, "facility.manage"))) return "notfound";
  const o = await orgOf(viewerId);
  if (!o) return "notfound";
  const [e] = await sql<{ id: string; name: string; readings: Readings }[]>`select id, name, readings from equipment where id = ${equipmentId} and organization_id = ${o.org}`;
  if (!e) return "notfound";
  const r = e.readings[key];
  if (!r || !Number.isFinite(value) || Math.abs(value) >= 1e8) return "invalid";
  await sql.begin(async (tx) => {
    const [x] = await tx<{ id: string }[]>`insert into equipment_reading (organization_id, equipment_id, key, value, taken_by_person_id)
      values (${o.org}, ${e.id}, ${key}, ${value}, ${viewerId}) returning id`;
    await audit(tx, o.org, viewerId, "facility.reading", "equipment_reading", x.id, { equipment: e.name, label: r.label, value, unit: r.unit });
  });
  return "ok";
}

export type LayoutChange = { id: string; x: number; y: number; w: number; h: number; name?: string };

/** Saves moved, resized or renamed rooms. A moved or renamed room is no longer a guess. */
export async function saveLayout(viewerId: string, rooms: LayoutChange[]): Promise<"ok" | "notfound" | "invalid"> {
  if (!isId(viewerId) || !(await can(viewerId, "facility.manage"))) return "notfound";
  const o = await orgOf(viewerId);
  if (!o) return "notfound";
  if (!Array.isArray(rooms) || rooms.length === 0 || rooms.length > 200) return "invalid";
  const clean: LayoutChange[] = [];
  for (const r of rooms) {
    if (!isId(r?.id) || ![r.x, r.y, r.w, r.h].every((n) => Number.isFinite(n))) return "invalid";
    const name = r.name === undefined ? undefined : String(r.name).trim();
    if (name !== undefined && (!name || name.length > 60)) return "invalid";
    const w = Math.round(Math.min(GRID.w, Math.max(10, r.w))), h = Math.round(Math.min(GRID.h, Math.max(10, r.h)));
    clean.push({ id: r.id, w, h, x: Math.round(Math.min(GRID.w - w, Math.max(0, r.x))), y: Math.round(Math.min(GRID.h - h, Math.max(0, r.y))), name });
  }
  const renamed = clean.filter((r) => r.name !== undefined);
  if (renamed.length) {
    // Rinks keep their names: public skating and the schedule find the rink by name.
    const rinks = await sql<{ id: string; name: string }[]>`select s.id, s.name from space s join space_type t on t.id = s.space_type_id
      where s.id = any(${renamed.map((r) => r.id)}::uuid[]) and t.key in ('rink', 'half_rink')`;
    if (rinks.some((k) => renamed.find((r) => r.id === k.id)?.name !== k.name)) return "invalid";
  }
  return sql.begin(async (tx) => {
    for (const r of clean) {
      const [hit] = await tx<{ id: string }[]>`update space set attributes = coalesce(attributes, '{}'::jsonb) || ${JSON.stringify({ x: r.x, y: r.y, w: r.w, h: r.h, guess: false })}::jsonb,
        name = coalesce(${r.name ?? null}, name) where id = ${r.id} and organization_id = ${o.org} and attributes ? 'x' returning id`;
      if (!hit) throw Object.assign(new Error("invalid"), { invalid: true });
    }
    await audit(tx, o.org, viewerId, "facility.layout", "facility", clean[0].id, { rooms: clean.length });
    return "ok" as const;
  }).catch((e) => { if (e?.invalid) return "invalid" as const; throw e; });
}

/** Gives a locker room to a team or group for a session (staff). */
/**
 * Gives a session a locker room. With `fromSpaceId`, moves the assignment in that room (its team and label stay);
 * without, adds one under `label`, replacing that label's other room for the session.
 */
export async function setLocker(viewerId: string, sessionId: string, spaceId: string, label: string, fromSpaceId?: string): Promise<"ok" | "notfound" | "taken" | "invalid"> {
  if (!isId(viewerId) || !isId(sessionId) || !isId(spaceId) || !(await can(viewerId, "facility.manage"))) return "notfound";
  if (fromSpaceId !== undefined && !isId(fromSpaceId)) return "notfound";
  const o = await orgOf(viewerId);
  if (!o) return "notfound";
  const name = (label ?? "").trim();
  if (!name || name.length > 80) return "invalid";
  return sql.begin(async (tx) => {
    const [s] = await tx<{ title: string; a: Date; b: Date }[]>`select title, starts_at - interval '30 minutes' as a, ends_at + interval '15 minutes' as b
      from scheduled_session where id = ${sessionId} and organization_id = ${o.org} and status <> 'cancelled'`;
    const [room] = await tx<{ name: string }[]>`select s.name from space s join space_type t on t.id = s.space_type_id where s.id = ${spaceId} and s.organization_id = ${o.org} and t.key = 'locker_room'`;
    if (!s || !room) return "notfound" as const;
    const [clash] = await tx`select 1 from locker_assignment where space_id = ${spaceId} and session_id <> ${sessionId} and starts_at < ${s.b} and ends_at > ${s.a}
      union all select 1 from closure where space_id = ${spaceId} and starts_at < ${s.b} and (ends_at is null or ends_at > ${s.a})`;
    if (clash) return "taken" as const;
    if (fromSpaceId) {
      if (fromSpaceId === spaceId) return "ok" as const;
      const [m] = await tx<{ id: string; label: string }[]>`update locker_assignment set space_id = ${spaceId}, source = 'manual'
        where session_id = ${sessionId} and space_id = ${fromSpaceId} and organization_id = ${o.org} returning id, label`;
      if (!m) return "notfound" as const;
      await audit(tx, o.org, viewerId, "facility.locker", "locker_assignment", m.id, { room: room.name, label: m.label, session: s.title });
      return "ok" as const;
    }
    // A change, not an extra room: whoever had this label for the session gives up their old room.
    const [prev] = await tx<{ groupId: string | null }[]>`delete from locker_assignment where session_id = ${sessionId} and label = ${name} and space_id <> ${spaceId}
      returning group_id as "groupId"`;
    const [l] = await tx<{ id: string }[]>`insert into locker_assignment (organization_id, session_id, space_id, group_id, label, starts_at, ends_at, source)
      values (${o.org}, ${sessionId}, ${spaceId}, ${prev?.groupId ?? null}, ${name}, ${s.a}, ${s.b}, 'manual')
      on conflict (session_id, space_id) do update set label = excluded.label, group_id = coalesce(excluded.group_id, locker_assignment.group_id), source = 'manual' returning id`;
    await audit(tx, o.org, viewerId, "facility.locker", "locker_assignment", l.id, { room: room.name, label: name, session: s.title });
    return "ok" as const;
  });
}

// ---------------------------------------------------------------------------------------------
// The Facility page.

export type Room = { id: string; name: string; type: string; floor: 1 | 2; x: number; y: number; w: number; h: number; guess: boolean; planned: boolean; state: RoomState };
export type RoomPanel = {
  room: Room;
  today: { title: string; when: string; kind: "session" | "locker"; cancelled: boolean; sessionId: string }[];
  workOrders: { number: number; title: string; status: string; priority: string }[];
  /** On this room, the room it's part of, or one of its parts (space names which). */
  closures: { id: string; when: string; reason: string; now: boolean; space: string }[];
  /** Its parts (a rink's halves), which can be closed on their own. */
  parts: { id: string; name: string }[];
  equipment: { id: string; name: string; readings: { key: string; label: string; unit: string; value: number | null; at: Date | null; flagged: boolean }[] }[];
  lockerRooms: { id: string; name: string }[];
  /** Today's live sessions here and their locker rooms: one row per assignment, or one with no room. */
  lockerRows: { sessionId: string; title: string; when: string; spaceId: string | null; room: string | null; label: string }[];
};
export type FacilityView = { rooms: Room[]; canManage: boolean; panel: RoomPanel | null; openWorkOrders: number; tz: string };

export async function facilityView(viewerId: string, roomId?: string): Promise<FacilityView | null> {
  if (!isId(viewerId) || !(await can(viewerId, "facility.view"))) return null;
  const o = await orgOf(viewerId);
  if (!o) return null;
  const canManage = await can(viewerId, "facility.manage");
  const [rows, closedNow, wo, flagged, busy, latest, partClosedNow] = await Promise.all([
    sql<(Omit<Room, "state"> & { parentId: string | null })[]>`
      select s.id, s.name, t.key as type, (s.attributes->>'floor')::int as floor, (s.attributes->>'x')::int as x, (s.attributes->>'y')::int as y,
        (s.attributes->>'w')::int as w, (s.attributes->>'h')::int as h, coalesce((s.attributes->>'guess')::boolean, false) as guess,
        coalesce((s.attributes->>'planned')::boolean, false) as planned, s.parent_space_id as "parentId"
      from space s join space_type t on t.id = s.space_type_id where s.organization_id = ${o.org} and s.attributes ? 'x' order by s.name`,
    sql<{ id: string }[]>`select distinct sp.id from space sp join closure c on (c.space_id = sp.id or c.space_id = sp.parent_space_id)
      where sp.organization_id = ${o.org} and c.starts_at <= now() and (c.ends_at is null or c.ends_at > now())`,
    sql<{ id: string; n: number }[]>`select space_id id, count(*)::int n from work_order where organization_id = ${o.org} and status not in ('done', 'cancelled') group by space_id`,
    sql<{ id: string }[]>`select distinct e.space_id id from equipment e cross join lateral jsonb_each(e.readings) r(key, def)
      cross join lateral (select value from equipment_reading x where x.equipment_id = e.id and x.key = r.key order by taken_at desc limit 1) v
      where e.organization_id = ${o.org} and (v.value < (r.def->>'min')::numeric or v.value > (r.def->>'max')::numeric)`,
    sql<{ id: string }[]>`select distinct coalesce(sp.parent_space_id, sp.id) id from scheduled_session s join space sp on sp.id = s.space_id
      where s.organization_id = ${o.org} and s.status <> 'cancelled' and s.starts_at <= now() and s.ends_at > now()
      union select space_id from locker_assignment where organization_id = ${o.org} and starts_at <= now() and ends_at > now()`,
    sql<{ n: number }[]>`select count(*)::int n from work_order where organization_id = ${o.org} and status not in ('done', 'cancelled')`,
    sql<{ id: string }[]>`select distinct sp.parent_space_id id from space sp join closure c on c.space_id = sp.id
      where sp.organization_id = ${o.org} and sp.parent_space_id is not null and c.starts_at <= now() and (c.ends_at is null or c.ends_at > now())`,
  ]);
  const has = (list: readonly { id: string }[], id: string) => list.some((x) => x.id === id);
  const rooms: Room[] = rows.map(({ parentId: _p, ...r }) => ({ ...r, floor: (r.floor === 2 ? 2 : 1) as 1 | 2, state: roomState({
    closedNow: has(closedNow, r.id), openWorkOrders: wo.find((x) => x.id === r.id)?.n ?? 0, flagged: has(flagged, r.id), inUse: has(busy, r.id), partClosed: has(partClosedNow, r.id) }) }));
  let panel: RoomPanel | null = null;
  if (isId(roomId)) {
    const [room] = await sql<(Omit<Room, "state" | "floor" | "x" | "y" | "w" | "h"> & { floor: number | null; x: number | null; y: number | null; w: number | null; h: number | null })[]>`
      select s.id, s.name, t.key as type, (s.attributes->>'floor')::int as floor, (s.attributes->>'x')::int as x, (s.attributes->>'y')::int as y,
        (s.attributes->>'w')::int as w, (s.attributes->>'h')::int as h, coalesce((s.attributes->>'guess')::boolean, false) as guess,
        coalesce((s.attributes->>'planned')::boolean, false) as planned
      from space s join space_type t on t.id = s.space_type_id where s.id = ${roomId} and s.organization_id = ${o.org}`;
    if (room) {
      const drawn = rooms.find((r) => r.id === room.id);
      const full: Room = drawn ?? { ...room, floor: 1, x: room.x ?? 0, y: room.y ?? 0, w: room.w ?? 0, h: room.h ?? 0, state: roomState({
        closedNow: has(closedNow, room.id), openWorkOrders: wo.find((x) => x.id === room.id)?.n ?? 0, flagged: has(flagged, room.id), inUse: has(busy, room.id) }) };
      const dayStart = sql`(now() at time zone ${o.tz})::date::timestamp at time zone ${o.tz}`;
      const [sessions, lockers, orders, closures, equipment, lockerRooms] = await Promise.all([
        sql<{ id: string; title: string; a: Date; b: Date; status: string }[]>`select s.id, s.title, s.starts_at a, s.ends_at b, s.status::text status from scheduled_session s
          where s.space_id in (select id from space where id = ${room.id} or parent_space_id = ${room.id}) and s.starts_at >= ${dayStart} and s.starts_at < ${dayStart} + interval '1 day' order by s.starts_at`,
        sql<{ sessionId: string; label: string; a: Date; b: Date; title: string }[]>`select l.session_id as "sessionId", l.label, l.starts_at a, l.ends_at b, s.title from locker_assignment l
          join scheduled_session s on s.id = l.session_id where l.space_id = ${room.id} and l.starts_at < ${dayStart} + interval '1 day' and l.ends_at > ${dayStart} order by l.starts_at`,
        sql<{ number: number; title: string; status: string; priority: string }[]>`select w.number, w.title, w.status, w.priority from work_order w
          where w.space_id = ${room.id} and w.status not in ('done', 'cancelled') order by (w.priority = 'urgent') desc, w.number desc`,
        sql<{ id: string; a: Date; b: Date | null; reason: string; now: boolean; space: string }[]>`select c.id, c.starts_at a, c.ends_at b, c.reason, c.starts_at <= now() as now, cs.name as space
          from closure c join space cs on cs.id = c.space_id
          where (c.space_id = ${room.id} or c.space_id = (select parent_space_id from space where id = ${room.id}) or cs.parent_space_id = ${room.id})
            and (c.ends_at is null or c.ends_at > now()) order by c.starts_at`,
        sql<{ id: string; name: string; readings: Readings }[]>`select id, name, readings from equipment where space_id = ${room.id} order by name`,
        sql<{ id: string; name: string }[]>`select s.id, s.name from space s join space_type t on t.id = s.space_type_id
          where s.organization_id = ${o.org} and t.key = 'locker_room' and not coalesce((s.attributes->>'planned')::boolean, false) order by s.name`,
      ]);
      const eq = [];
      for (const e of equipment) {
        const last = await sql<{ key: string; value: string; at: Date }[]>`select distinct on (key) key, value, taken_at at from equipment_reading
          where equipment_id = ${e.id} order by key, taken_at desc`;
        eq.push({ id: e.id, name: e.name, readings: Object.entries(e.readings).map(([key, d]) => {
          const r = last.find((x) => x.key === key);
          const value = r ? Number(r.value) : null;
          return { key, label: d.label, unit: d.unit, value, at: r ? new Date(r.at) : null, flagged: value !== null && readingFlag(value, d) };
        }) });
      }
      panel = {
        room: full,
        today: [
          ...sessions.map((s) => ({ title: s.title, when: sessionWhen(new Date(s.a), new Date(s.b), o.tz), kind: "session" as const, cancelled: s.status === "cancelled", sessionId: s.id })),
          ...lockers.map((l) => ({ title: `${l.label} (${l.title})`, when: sessionWhen(new Date(l.a), new Date(l.b), o.tz), kind: "locker" as const, cancelled: false, sessionId: l.sessionId })),
        ],
        workOrders: [...orders],
        closures: closures.map((c) => ({ id: c.id, reason: c.reason, now: c.now, space: c.space, when: closureWhen(new Date(c.a), c.b ? new Date(c.b) : null, o.tz) })),
        equipment: eq,
        lockerRooms: [...lockerRooms],
        lockerRows: [],
        parts: [...await sql<{ id: string; name: string }[]>`select id, name from space where parent_space_id = ${room.id} order by name`],
      };
      const live = sessions.filter((x) => x.status !== "cancelled");
      if (live.length) {
        const held = await sql<{ sessionId: string; spaceId: string; room: string; label: string }[]>`select l.session_id as "sessionId", l.space_id as "spaceId", s.name as room, l.label
          from locker_assignment l join space s on s.id = l.space_id where l.session_id = any(${live.map((x) => x.id)}::uuid[]) order by s.name`;
        panel.lockerRows = live.flatMap((x): RoomPanel["lockerRows"] => {
          const when = sessionWhen(new Date(x.a), new Date(x.b), o.tz);
          const mine = held.filter((h) => h.sessionId === x.id);
          return mine.length ? mine.map((h) => ({ sessionId: x.id, title: x.title, when, spaceId: h.spaceId, room: h.room, label: h.label }))
            : [{ sessionId: x.id, title: x.title, when, spaceId: null, room: null, label: x.title }];
        });
      }
    }
  }
  return { rooms, canManage, panel, openWorkOrders: latest[0]?.n ?? 0, tz: o.tz };
}

/** Every drawn room, for the Report a problem picker. */
export async function reportableRooms(personId: string): Promise<{ id: string; name: string; floor: number }[]> {
  if (!isId(personId)) return [];
  const o = await orgOf(personId);
  if (!o) return [];
  return [...await sql<{ id: string; name: string; floor: number }[]>`select id, name, coalesce((attributes->>'floor')::int, 1) as floor from space
    where organization_id = ${o.org} and attributes ? 'x' and not coalesce((attributes->>'planned')::boolean, false) order by 3, 2`];
}
