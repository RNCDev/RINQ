/**
 * Tickets for public sessions: what they cost, who is a member, buying online, the front desk
 * (check-in, walk-ins, member check-in, void) and setting prices.
 *
 * - A session's values come from its series (lib/public-skating.ts) unless its override says otherwise.
 * - Member discount applies to admission only; under 4 is free; rentals are full price.
 * - Heads (admissions, member admissions, under 4s) count against capacity on every order that
 *   isn't void. The capacity check and the insert share one transaction with the session row locked.
 * - Member prices online need a log-in: each member must be the viewer, in their household, or a ward.
 * - Prices are fixed on the order when sold: changing a series or override never re-prices it.
 * Paying changes only the database: no card is charged and nothing is emailed.
 */
import { randomInt } from "node:crypto";
import { sqlClient as sql } from "@/db/client";
import { nowLocal } from "./cal";
import { can } from "./rbac";
import { SERIES_DEFAULTS } from "./public-skating";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

export type Code = "ok" | "notfound" | "invalid" | "soldout" | "closed";
export type Counts = { adults: number; under4: number; rentals: number; members: string[] };
export type LineKind = "admission" | "member" | "under4" | "rental";
export type Line = { kind: LineKind; personId: string | null; quantity: number; unitCents: number; discountPct: number; amountCents: number };
export type Effective = { admissionCents: number; rentalCents: number; memberDiscountPct: number; capacity: number;
  overridden: { admission: boolean; rental: boolean; discount: boolean; capacity: boolean } };
export type SessionInfo = { id: string; org: string; title: string; day: string; startMin: number; endMin: number; status: string; endsAt: Date; ended: boolean };

export const MAX_HEADS = 20;
const ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";
const CODE = new RegExp(`^[${ALPHABET}]{10}$`);
export const normalizeCode = (c: unknown) => (typeof c === "string" ? c.toUpperCase().replace(/[\s-]/g, "") : "");
const newCode = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Control characters (NUL among them) never reach the database. */
const CONTROL = /[\u0000-\u001f\u007f]/;
const NAME = sql`coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name`;
export const dayLabel = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
export const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const intIn = (x: unknown, lo: number, hi: number): x is number => typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi;

const HEADS = sql`l.kind in ('admission', 'member', 'under4')`;

// ---------- sessions and prices ----------

/** A session's effective ticket values. Null unless it's a public session that isn't cancelled. */
export async function effective(sessionId: string): Promise<(Effective & { session: SessionInfo }) | null> {
  if (!isId(sessionId)) return null;
  const [r] = await sql<(SessionInfo & { sa: number; sr: number; sd: number; sc: number; oa: number | null; or: number | null; od: number | null; oc: number | null })[]>`
    select s.id, s.organization_id as org, s.title, s.status::text as status, s.ends_at as "endsAt", s.ends_at <= now() as ended,
      to_char(s.starts_at at time zone o.timezone, 'YYYY-MM-DD') as day,
      (extract(hour from s.starts_at at time zone o.timezone) * 60 + extract(minute from s.starts_at at time zone o.timezone))::int as "startMin",
      (extract(hour from s.ends_at at time zone o.timezone) * 60 + extract(minute from s.ends_at at time zone o.timezone))::int as "endMin",
      ts.admission_cents sa, ts.rental_cents sr, ts.member_discount_pct sd, ts.capacity sc,
      ov.admission_cents oa, ov.rental_cents "or", ov.member_discount_pct od, ov.capacity oc
    from scheduled_session s join allocation a on a.id = s.allocation_id join ticket_series ts on ts.id = a.ticket_series_id
    join organization o on o.id = s.organization_id left join ticket_override ov on ov.session_id = s.id
    where s.id = ${sessionId} and a.kind = 'public' and s.status <> 'cancelled'`;
  if (!r) return null;
  const { sa, sr, sd, sc, oa, or, od, oc, ...session } = r;
  return {
    session, admissionCents: oa ?? sa, rentalCents: or ?? sr, memberDiscountPct: od ?? sd, capacity: oc ?? sc,
    overridden: { admission: oa !== null, rental: or !== null, discount: od !== null, capacity: oc !== null },
  };
}

/** Heads sold (and checked in) on a session. */
async function heads(sessionId: string) {
  const [h] = await sql<{ sold: number; checkedIn: number }[]>`
    select coalesce(sum(l.quantity) filter (where o.status <> 'void'), 0)::int sold,
      coalesce(sum(l.quantity) filter (where o.status = 'checked_in'), 0)::int "checkedIn"
    from ticket_line l join ticket_order o on o.id = l.order_id where o.session_id = ${sessionId} and ${HEADS}`;
  return h;
}

export async function headcount(sessionId: string) {
  const e = await effective(sessionId);
  if (!e) return { sold: 0, checkedIn: 0, capacity: 0, left: 0 };
  const h = await heads(sessionId);
  return { ...h, capacity: e.capacity, left: Math.max(0, e.capacity - h.sold) };
}

// ---------- members ----------

/** Which of these people are members on a day: recorded as members, holding a membership, or covered by a family membership. */
export async function membersAmong(ids: string[], day: string): Promise<Set<string>> {
  const ok = ids.filter(isId);
  if (!ok.length) return new Set();
  const rows = await sql<{ id: string }[]>`
    with p as (select unnest(${ok}::uuid[]) id),
    active as (select e.holder_person_id, e.holder_household_id, f.name, f.details as offering_details from entitlement e join offering f on f.id = e.offering_id
      where f.kind = 'membership' and e.status = 'active'
        and (e.valid_from is null or e.valid_from::date <= ${day}::date) and (e.valid_until is null or e.valid_until::date >= ${day}::date)),
    family as (select * from active where name ilike '%family%' or offering_details->>'family' = 'true')
    select p.id from p where
      exists (select 1 from person x where x.id = p.id and x.lifecycle_stage = 'member')
      or exists (select 1 from active a where a.holder_person_id = p.id)
      or exists (select 1 from family f where f.holder_household_id in (select household_id from household_member where person_id = p.id))
      or exists (select 1 from family f where f.holder_person_id in
        (select hm2.person_id from household_member hm join household_member hm2 on hm2.household_id = hm.household_id where hm.person_id = p.id))`;
  return new Set(rows.map((r) => r.id));
}

export async function isMember(personId: string, day: string) {
  return (await membersAmong([personId], day)).has(personId);
}

/** The people a logged-in buyer can buy member tickets for: themselves, their household, their wards. */
export async function household(viewerId: string, day = nowLocal().today): Promise<{ id: string; name: string; member: boolean }[]> {
  if (!isId(viewerId)) return [];
  const people = await sql<{ id: string; name: string }[]>`
    with ids as (
      select ${viewerId}::uuid id
      union select hm2.person_id from household_member hm join household_member hm2 on hm2.household_id = hm.household_id where hm.person_id = ${viewerId}
      union select minor_person_id from guardianship where guardian_person_id = ${viewerId} and ended_at is null)
    select p.id, ${NAME} as name from person p join ids on ids.id = p.id order by p.id = ${viewerId} desc, p.first_name`;
  const members = await membersAmong(people.map((p) => p.id), day);
  return people.map((p) => ({ ...p, member: members.has(p.id) }));
}

// ---------- pricing ----------

function lines(e: Effective, c: Counts): Line[] {
  const out: Line[] = [];
  if (c.adults) out.push({ kind: "admission", personId: null, quantity: c.adults, unitCents: e.admissionCents, discountPct: 0, amountCents: c.adults * e.admissionCents });
  for (const m of c.members) {
    out.push({ kind: "member", personId: m, quantity: 1, unitCents: e.admissionCents, discountPct: e.memberDiscountPct, amountCents: Math.round(e.admissionCents * (100 - e.memberDiscountPct) / 100) });
  }
  if (c.under4) out.push({ kind: "under4", personId: null, quantity: c.under4, unitCents: 0, discountPct: 0, amountCents: 0 });
  if (c.rentals) out.push({ kind: "rental", personId: null, quantity: c.rentals, unitCents: e.rentalCents, discountPct: 0, amountCents: c.rentals * e.rentalCents });
  return out;
}

/** Counts that make sense: whole numbers, 1–20 heads, no more rentals than heads, members listed once. */
function cleanCounts(c: unknown): Counts | null {
  if (!c || typeof c !== "object") return null;
  const { adults, under4, rentals, members } = c as Record<string, unknown>;
  if (!intIn(adults, 0, MAX_HEADS) || !intIn(under4, 0, MAX_HEADS) || !intIn(rentals, 0, MAX_HEADS) || !Array.isArray(members)) return null;
  if (!members.every(isId) || new Set(members).size !== members.length) return null;
  const n = adults + under4 + members.length;
  if (n < 1 || n > MAX_HEADS || rentals > n) return null;
  return { adults, under4, rentals, members: members as string[] };
}

export async function quote(sessionId: string, counts: Counts, viewerId: string | null): Promise<{ lines: Line[]; totalCents: number } | "invalid"> {
  const e = await effective(sessionId);
  const c = cleanCounts(counts);
  if (!e || !c) return "invalid";
  if (c.members.length) {
    if (!isId(viewerId)) return "invalid";
    const mine = await household(viewerId, e.session.day);
    if (!c.members.every((m) => mine.some((p) => p.id === m && p.member))) return "invalid";
  }
  const ls = lines(e, c);
  return { lines: ls, totalCents: ls.reduce((t, l) => t + l.amountCents, 0) };
}

// ---------- selling ----------

type Sale = { e: Effective & { session: SessionInfo }; lines: Line[]; buyerName: string; buyerEmail: string | null; buyerPersonId: string | null;
  channel: "online" | "door"; sellerId: string | null; checkIn: boolean; demo?: boolean };

/** Inserts an order with the session row locked, refusing past capacity. */
async function place(s: Sale): Promise<{ code: Code; ticket?: string }> {
  const want = s.lines.filter((l) => l.kind !== "rental").reduce((t, l) => t + l.quantity, 0);
  const total = s.lines.reduce((t, l) => t + l.amountCents, 0);
  return sql.begin(async (tx) => {
    await tx`select id from scheduled_session where id = ${s.e.session.id} for update`;
    const [h] = await tx<{ sold: number }[]>`select coalesce(sum(l.quantity), 0)::int sold from ticket_line l join ticket_order o on o.id = l.order_id
      where o.session_id = ${s.e.session.id} and o.status <> 'void' and ${HEADS}`;
    if (h.sold + want > s.e.capacity) return { code: "soldout" as Code };
    // A member gets one ticket per session: checked here, under the lock, so a double click or two desks can't give two.
    const members = s.lines.filter((l) => l.kind === "member" && l.personId).map((l) => l.personId as string);
    if (members.length) {
      const [dup] = await tx<{ n: number }[]>`select count(*)::int n from ticket_line l join ticket_order o on o.id = l.order_id
        where o.session_id = ${s.e.session.id} and o.status <> 'void' and l.person_id = any(${members}::uuid[])`;
      if (dup.n) return { code: "invalid" as Code };
    }
    let id: string | undefined;
    let code = "";
    for (let i = 0; i < 5 && !id; i++) {
      code = newCode();
      [{ id } = { id: undefined }] = await tx<{ id: string }[]>`
        insert into ticket_order (organization_id, session_id, code, buyer_name, buyer_email, buyer_person_id, sold_by_person_id, channel, status, total_cents,
          checked_in_at, checked_in_by_person_id, demo)
        values (${s.e.session.org}, ${s.e.session.id}, ${code}, ${s.buyerName}, ${s.buyerEmail}, ${s.buyerPersonId}, ${s.sellerId}, ${s.channel},
          ${s.checkIn ? "checked_in" : "valid"}, ${total}, case when ${s.checkIn} then now() end, ${s.checkIn ? s.sellerId : null}, ${s.demo ?? false})
        on conflict (code) do nothing returning id`;
    }
    if (!id) throw new Error("Could not make a ticket code");
    for (const l of s.lines) {
      await tx`insert into ticket_line (organization_id, order_id, kind, person_id, quantity, unit_cents, discount_pct, amount_cents)
        values (${s.e.session.org}, ${id}, ${l.kind}, ${l.personId}, ${l.quantity}, ${l.unitCents}, ${l.discountPct}, ${l.amountCents})`;
    }
    return { code: "ok" as Code, ticket: code };
  });
}

export type BuyInput = { sessionId: string; counts: Counts; buyerName: string; buyerEmail: string; viewerId: string | null };

/** Buying online. Guests give a name and email; a logged-in buyer defaults to their own. */
export async function buy(input: BuyInput): Promise<{ code: Code; ticket?: string }> {
  const e = await effective(input.sessionId);
  if (!e) return { code: "notfound" };
  if (e.session.ended) return { code: "closed" };
  const q = await quote(input.sessionId, input.counts, input.viewerId);
  if (q === "invalid") return { code: "invalid" };
  let name = typeof input.buyerName === "string" ? input.buyerName.trim() : "";
  let email = typeof input.buyerEmail === "string" ? input.buyerEmail.trim() : "";
  const viewer = isId(input.viewerId) ? input.viewerId : null;
  if (viewer) {
    const [me] = await sql<{ name: string; email: string | null }[]>`select ${NAME} as name,
      (select value from contact_point c where c.person_id = p.id and c.kind = 'email' order by c.is_primary desc limit 1) as email
      from person p where p.id = ${viewer}`;
    if (!me) return { code: "invalid" };
    name ||= me.name;
    email ||= me.email ?? "";
  }
  if (name.length < 1 || name.length > 80 || CONTROL.test(name)) return { code: "invalid" };
  if (email ? email.length > 254 || !EMAIL.test(email) || CONTROL.test(email) : !viewer) return { code: "invalid" };
  return place({ e, lines: q.lines, buyerName: name, buyerEmail: email || null, buyerPersonId: viewer, channel: "online", sellerId: null, checkIn: false });
}

// ---------- the ticket ----------

export type TicketView = { code: string; sessionId: string; title: string; day: string; startMin: number; endMin: number; channel: string; status: "valid" | "checked_in" | "void";
  totalCents: number; buyerFirstName: string; checkedInAt: Date | null; voidedAt: Date | null; demo: boolean;
  lines: { kind: LineKind; quantity: number; amountCents: number; discountPct: number; name: string | null }[] };

export async function byCode(raw: string): Promise<TicketView | null> {
  const code = normalizeCode(raw);
  if (!CODE.test(code)) return null;
  const [o] = await sql<(Omit<TicketView, "lines" | "buyerFirstName"> & { id: string; buyer: string })[]>`
    select o.id, o.code, o.session_id as "sessionId", s.title, o.channel::text as channel, o.status::text as status, o.total_cents as "totalCents",
      o.buyer_name as buyer, o.checked_in_at as "checkedInAt", o.voided_at as "voidedAt", o.demo,
      to_char(s.starts_at at time zone g.timezone, 'YYYY-MM-DD') as day,
      (extract(hour from s.starts_at at time zone g.timezone) * 60 + extract(minute from s.starts_at at time zone g.timezone))::int as "startMin",
      (extract(hour from s.ends_at at time zone g.timezone) * 60 + extract(minute from s.ends_at at time zone g.timezone))::int as "endMin"
    from ticket_order o join scheduled_session s on s.id = o.session_id join organization g on g.id = o.organization_id where o.code = ${code}`;
  if (!o) return null;
  const ls = await sql<TicketView["lines"]>`select l.kind::text as kind, l.quantity, l.amount_cents as "amountCents", l.discount_pct as "discountPct",
      coalesce(p.preferred_name, p.first_name) as name
    from ticket_line l left join person p on p.id = l.person_id where l.order_id = ${o.id}
    order by array_position(array['admission', 'member', 'under4', 'rental'], l.kind::text), p.first_name`;
  const { id: _id, buyer, ...rest } = o;
  void _id;
  return { ...rest, buyerFirstName: buyer.trim().split(/\s+/)[0] ?? "", lines: ls };
}

// ---------- the front desk ----------

export type CheckInResult = "ok" | "already" | "void" | "othersession" | "unknown";

/** Null unless the viewer sells tickets. Checks in every person on the order at once. */
export async function checkIn(viewerId: string, sessionId: string, raw: string): Promise<{ result: CheckInResult; ticket?: TicketView } | null> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.sell"))) return null;
  const t = await byCode(raw);
  if (!t) return { result: "unknown" };
  if (t.sessionId !== sessionId) return { result: "othersession", ticket: t };
  if (t.status === "void") return { result: "void", ticket: t };
  if (t.status === "checked_in") return { result: "already", ticket: t };
  const done = await sql`update ticket_order set status = 'checked_in', checked_in_at = now(), checked_in_by_person_id = ${viewerId}
    where code = ${t.code} and status = 'valid' returning id`;
  return { result: done.length ? "ok" : "already", ticket: (await byCode(t.code)) ?? t };
}

/** A walk-in: guest heads only, sold at the door and checked in at once. */
export async function doorSale(viewerId: string, sessionId: string, counts: Counts, buyerName?: string): Promise<{ code: Code; ticket?: string }> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.sell"))) return { code: "notfound" };
  const e = await effective(sessionId);
  if (!e) return { code: "notfound" };
  if (e.session.ended) return { code: "closed" };
  const c = cleanCounts(counts);
  if (!c || c.members.length) return { code: "invalid" };
  if (typeof buyerName === "string" && CONTROL.test(buyerName)) return { code: "invalid" };
  const name = typeof buyerName === "string" && buyerName.trim() ? buyerName.trim().slice(0, 80) : "Walk-in";
  return place({ e, lines: lines(e, c), buyerName: name, buyerEmail: null, buyerPersonId: null, channel: "door", sellerId: viewerId, checkIn: true });
}

/** Members (and non-members) matching a name, for the desk. */
export async function memberLookup(viewerId: string, sessionId: string, q: string): Promise<{ id: string; name: string; member: boolean; checkedIn: boolean }[]> {
  const text = typeof q === "string" ? q.trim() : "";
  if (text.length < 2 || text.length > 60 || CONTROL.test(text) || !isId(viewerId) || !(await can(viewerId, "tickets.sell"))) return [];
  const e = await effective(sessionId);
  if (!e) return [];
  const like = `%${text.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const people = await sql<{ id: string; name: string; checkedIn: boolean }[]>`
    select p.id, ${NAME} as name, exists (select 1 from ticket_line l join ticket_order o on o.id = l.order_id
        where o.session_id = ${sessionId} and o.status <> 'void' and l.person_id = p.id) as "checkedIn"
    from person p where p.organization_id = ${e.session.org}
      and (${NAME} ilike ${like} or p.first_name ilike ${like} or p.last_name ilike ${like})
    order by p.last_name, p.first_name limit 10`;
  const members = await membersAmong(people.map((p) => p.id), e.session.day);
  return people.map((p) => ({ ...p, member: members.has(p.id) }));
}

/** Checks a member in at the member price, once per session. */
export async function memberCheckIn(viewerId: string, sessionId: string, personId: string): Promise<{ code: Code; ticket?: string }> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.sell"))) return { code: "notfound" };
  const e = await effective(sessionId);
  if (!e || !isId(personId)) return { code: "notfound" };
  if (e.session.ended) return { code: "closed" };
  if (!(await isMember(personId, e.session.day))) return { code: "invalid" };
  const [already] = await sql<{ n: number }[]>`select count(*)::int n from ticket_line l join ticket_order o on o.id = l.order_id
    where o.session_id = ${sessionId} and o.status <> 'void' and l.person_id = ${personId}`;
  if (already.n) return { code: "invalid" };
  const [p] = await sql<{ name: string }[]>`select ${NAME} as name from person p where p.id = ${personId}`;
  return place({ e, lines: lines(e, { adults: 0, under4: 0, rentals: 0, members: [personId] }), buyerName: p.name, buyerEmail: null,
    buyerPersonId: personId, channel: "door", sellerId: viewerId, checkIn: true });
}

/** Voids an order nobody has used yet, freeing its seats. Logged. */
export async function voidOrder(viewerId: string, raw: string): Promise<Code> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.sell"))) return "notfound";
  const t = await byCode(raw);
  if (!t) return "notfound";
  if (t.status !== "valid") return "invalid";
  return sql.begin(async (tx) => {
    const [o] = await tx<{ org: string; id: string }[]>`update ticket_order set status = 'void', voided_at = now(), voided_by_person_id = ${viewerId}
      where code = ${t.code} and status = 'valid' returning organization_id org, id`;
    if (!o) return "invalid" as Code;
    await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
      values (${o.org}, ${viewerId}, 'tickets.void', 'ticket_order', ${o.id}, null, ${JSON.stringify({ code: t.code, title: t.title, day: dayLabel(t.day) })}::jsonb)`;
    return "ok" as Code;
  });
}

export type DeskSession = { id: string; title: string; startMin: number; endMin: number; ended: boolean; sold: number; checkedIn: number; capacity: number; left: number };

/** A day's public sessions with headcount. Null unless the viewer sells tickets. */
export async function deskSessions(viewerId: string, day: string): Promise<DeskSession[] | null> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.sell"))) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
  const ids = await sql<{ id: string }[]>`select s.id from scheduled_session s join allocation a on a.id = s.allocation_id join organization o on o.id = s.organization_id
    where a.kind = 'public' and s.status <> 'cancelled' and (s.starts_at at time zone o.timezone)::date = ${day}::date order by s.starts_at`;
  const out: DeskSession[] = [];
  for (const { id } of ids) {
    const e = await effective(id);
    if (!e) continue;
    const h = await heads(id);
    out.push({ id, title: e.session.title, startMin: e.session.startMin, endMin: e.session.endMin, ended: e.session.ended, ...h, capacity: e.capacity, left: Math.max(0, e.capacity - h.sold) });
  }
  return out;
}

export type OrderRow = { code: string; buyer: string; channel: string; status: string; heads: number; totalCents: number; demo: boolean };

/** A session's orders for the desk, newest first. Null unless the viewer sells tickets. */
export async function sessionOrders(viewerId: string, sessionId: string): Promise<OrderRow[] | null> {
  if (!isId(viewerId) || !isId(sessionId) || !(await can(viewerId, "tickets.sell"))) return null;
  return sql<OrderRow[]>`select o.code, o.buyer_name as buyer, o.channel::text as channel, o.status::text as status, o.total_cents as "totalCents", o.demo,
      coalesce((select sum(l.quantity) from ticket_line l where l.order_id = o.id and ${HEADS}), 0)::int as heads
    from ticket_order o where o.session_id = ${sessionId} order by o.created_at desc limit 200`;
}

// ---------- prices ----------

export type Values = { admissionCents: number; rentalCents: number; memberDiscountPct: number; capacity: number };
const RANGES: Record<keyof Values, [number, number]> = { admissionCents: [0, 100000], rentalCents: [0, 100000], memberDiscountPct: [0, 100], capacity: [1, 2000] };
const LABEL: Record<keyof Values, string> = { admissionCents: "admission", rentalCents: "rental", memberDiscountPct: "member discount", capacity: "capacity" };
const show = (k: keyof Values, v: number) => (k === "memberDiscountPct" ? `${v}%` : k === "capacity" ? String(v) : money(v));
const changes = (a: Values, b: Values) => (Object.keys(LABEL) as (keyof Values)[]).filter((k) => a[k] !== b[k]).map((k) => `${LABEL[k]} ${show(k, a[k])} → ${show(k, b[k])}`).join(", ");

export type SeriesRow = Values & { id: string; key: string; name: string };

export async function seriesList(viewerId: string): Promise<SeriesRow[] | null> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.manage"))) return null;
  return sql<SeriesRow[]>`select ts.id, ts.key, ts.name, ts.admission_cents as "admissionCents", ts.rental_cents as "rentalCents",
      ts.member_discount_pct as "memberDiscountPct", ts.capacity
    from ticket_series ts join person p on p.organization_id = ts.organization_id where p.id = ${viewerId}
    order by array_position(array['friday', 'saturday', 'holiday'], ts.key)`;
}

export async function setSeries(viewerId: string, key: string, values: Values): Promise<Code> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.manage"))) return "notfound";
  if (typeof key !== "string" || !Object.hasOwn(SERIES_DEFAULTS, key)) return "notfound";
  if (!values || !(Object.keys(RANGES) as (keyof Values)[]).every((k) => intIn(values[k], ...RANGES[k]))) return "invalid";
  const row = (await seriesList(viewerId))?.find((s) => s.key === key);
  if (!row) return "notfound";
  const said = changes(row, values);
  if (!said) return "ok";
  await sql.begin(async (tx) => {
    await tx`update ticket_series set admission_cents = ${values.admissionCents}, rental_cents = ${values.rentalCents},
      member_discount_pct = ${values.memberDiscountPct}, capacity = ${values.capacity} where id = ${row.id}`;
    await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
      select organization_id, ${viewerId}, 'tickets.series', 'ticket_series', id, null, ${JSON.stringify({ name: row.name, changes: said })}::jsonb
      from ticket_series where id = ${row.id}`;
  });
  return "ok";
}

/** Sets a session's exceptions (a missing or null value = the series value), or clears them all with null. */
export async function setOverride(viewerId: string, sessionId: string, values: Partial<Record<keyof Values, number | null>> | null): Promise<Code> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.manage"))) return "notfound";
  const e = await effective(sessionId);
  if (!e) return "notfound";
  const v = values ?? {};
  if (typeof v !== "object") return "invalid";
  for (const k of Object.keys(RANGES) as (keyof Values)[]) {
    const x = v[k];
    if (x !== undefined && x !== null && !intIn(x, ...RANGES[k])) return "invalid";
  }
  const pick = (k: keyof Values) => (v[k] === undefined ? null : v[k]) as number | null;
  const before: Values = { admissionCents: e.admissionCents, rentalCents: e.rentalCents, memberDiscountPct: e.memberDiscountPct, capacity: e.capacity };
  await sql.begin(async (tx) => {
    if (!values || (Object.keys(RANGES) as (keyof Values)[]).every((k) => pick(k) === null)) await tx`delete from ticket_override where session_id = ${sessionId}`;
    else {
      await tx`insert into ticket_override (organization_id, session_id, admission_cents, rental_cents, member_discount_pct, capacity)
        values (${e.session.org}, ${sessionId}, ${pick("admissionCents")}, ${pick("rentalCents")}, ${pick("memberDiscountPct")}, ${pick("capacity")})
        on conflict (session_id) do update set admission_cents = excluded.admission_cents, rental_cents = excluded.rental_cents,
          member_discount_pct = excluded.member_discount_pct, capacity = excluded.capacity`;
    }
  });
  const after = await effective(sessionId);
  const said = after ? changes(before, after) : "";
  if (said) {
    await sql`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
      values (${e.session.org}, ${viewerId}, 'tickets.override', 'scheduled_session', ${sessionId}, null,
        ${JSON.stringify({ title: e.session.title, day: dayLabel(e.session.day), changes: said })}::jsonb)`;
  }
  return "ok";
}

export type OverrideRow = { id: string; title: string; day: string; startMin: number } & Record<keyof Values, number | null>;

/** A series' next sessions with their overrides (null = the series value). Null unless the viewer sets prices. */
export async function seriesSessions(viewerId: string, key: string, n = 8): Promise<OverrideRow[] | null> {
  if (!isId(viewerId) || !(await can(viewerId, "tickets.manage"))) return null;
  if (typeof key !== "string" || !Object.hasOwn(SERIES_DEFAULTS, key)) return [];
  return sql<OverrideRow[]>`
    select s.id, s.title, to_char(s.starts_at at time zone o.timezone, 'YYYY-MM-DD') as day,
      (extract(hour from s.starts_at at time zone o.timezone) * 60 + extract(minute from s.starts_at at time zone o.timezone))::int as "startMin",
      ov.admission_cents as "admissionCents", ov.rental_cents as "rentalCents", ov.member_discount_pct as "memberDiscountPct", ov.capacity
    from scheduled_session s join allocation a on a.id = s.allocation_id join ticket_series ts on ts.id = a.ticket_series_id
    join organization o on o.id = s.organization_id join person p on p.organization_id = s.organization_id and p.id = ${viewerId}
    left join ticket_override ov on ov.session_id = s.id
    where ts.key = ${key} and s.status <> 'cancelled' and s.ends_at > now() order by s.starts_at limit ${Math.min(Math.max(1, n), 20)}`;
}
