/**
 * Public skating on the rink schedule. lib/club.ts stays the definition of when public skating
 * runs (publicDay); this makes those sessions real: a "Public skating" plan with `public`
 * allocations on the main rink, each tied to a ticket series that prices it.
 *
 * - ensurePublicSchedule(org) is idempotent and safe to call on any page (dev and live alike):
 *   it makes the series (only if missing), the plan, allocations and dated sessions once.
 * - makeRoom(org) moves the made-up sample blocks that clash with public skating on the main
 *   rink (public skating is the club's real schedule) and cancels one-off clashes.
 */
import { notClosed } from "./facility-data";
import { sqlClient as sql } from "@/db/client";
import { addDays, weekdayOf } from "./cal";
import { publicDay, type PublicSession } from "./club";

export const PUBLIC_PLAN = "Public skating";
const SAMPLE_PLAN = "Sample ice plan (generated)";
const FIRST_DAY = "2026-09-11";
const LAST_DAY = "2027-06-18";
const CLOSED: Record<string, string> = { "2026-12-25": "Club closed for the holiday", "2027-01-01": "Club closed for the holiday" };

export type SeriesKey = "friday" | "saturday" | "holiday";
export const SERIES_DEFAULTS: Record<SeriesKey, { name: string; admissionCents: number; rentalCents: number; memberDiscountPct: number; capacity: number }> = {
  friday: { name: "Friday night public skating", admissionCents: 1000, rentalCents: 400, memberDiscountPct: 100, capacity: 200 },
  saturday: { name: "Saturday afternoon public skating", admissionCents: 800, rentalCents: 400, memberDiscountPct: 100, capacity: 200 },
  holiday: { name: "Holiday afternoons", admissionCents: 800, rentalCents: 400, memberDiscountPct: 100, capacity: 200 },
};
const SERIES_OF: Record<string, SeriesKey> = { fri: "friday", sat: "saturday", hol: "holiday" };

/** Sample blocks on the main rink that move out of public skating's way (weekday, old start → new start). */
const MOVES: { weekday: number; from: string; to: string }[] = [
  { weekday: 6, from: "12:00", to: "17:00" },
  { weekday: 6, from: "13:15", to: "18:15" },
  { weekday: 5, from: "21:45", to: "22:30" },
];

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Heads sold on a session (admissions, member admissions and under 4s on orders that aren't void). */
export const soldSql = (sessionExpr: ReturnType<typeof sql>) => sql`
  (select coalesce(sum(l.quantity), 0)::int from ticket_line l join ticket_order o on o.id = l.order_id
    where o.session_id = ${sessionExpr} and o.status <> 'void' and l.kind in ('admission', 'member', 'under4'))`;

/** The three series, created with defaults if missing. Never changes existing values. */
export async function ensureSeries(orgId: string) {
  for (const [key, d] of Object.entries(SERIES_DEFAULTS)) {
    await sql`insert into ticket_series (organization_id, key, name, admission_cents, rental_cents, member_discount_pct, capacity)
      values (${orgId}, ${key}, ${d.name}, ${d.admissionCents}, ${d.rentalCents}, ${d.memberDiscountPct}, ${d.capacity})
      on conflict (organization_id, key) do nothing`;
  }
}

export async function ensurePublicSchedule(orgId: string) {
  if (!UUID.test(orgId)) return;
  const [have] = await sql<{ n: number }[]>`select count(*)::int n from scheduled_session s join allocation a on a.id = s.allocation_id
    join allocation_plan p on p.id = a.plan_id where p.organization_id = ${orgId} and p.name = ${PUBLIC_PLAN}`;
  if (have.n > 0) return;
  await ensureSeries(orgId);
  let made = false;
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`public-skating:${orgId}`}))`;
    const [again] = await tx<{ n: number }[]>`select count(*)::int n from allocation_plan where organization_id = ${orgId} and name = ${PUBLIC_PLAN}`;
    if (again.n > 0) return;
    const [org] = await tx<{ tz: string }[]>`select timezone tz from organization where id = ${orgId}`;
    const [rink] = await tx<{ id: string }[]>`select id from space where organization_id = ${orgId} and name = 'Main rink' and parent_space_id is null limit 1`;
    if (!org || !rink) return;
    const series = Object.fromEntries((await tx<{ key: string; id: string }[]>`select key, id from ticket_series where organization_id = ${orgId}`).map((r) => [r.key, r.id]));
    const [plan] = await tx<{ id: string }[]>`insert into allocation_plan (organization_id, name, status, starts_on, ends_on, published_at)
      values (${orgId}, ${PUBLIC_PLAN}, 'published', ${FIRST_DAY}, ${LAST_DAY}, now()) returning id`;

    // Every public skate, from the website's definition.
    const days: { day: string; s: PublicSession; key: SeriesKey }[] = [];
    for (let d = FIRST_DAY; d <= LAST_DAY; d = addDays(d, 1)) {
      for (const s of publicDay(d).filter((x) => x.kind === "skate")) days.push({ day: d, s, key: SERIES_OF[s.id.slice(0, 3)] });
    }
    // Allocations: Friday and Saturday weekly, one per holiday date.
    const alloc = new Map<string, string>();
    const allocFor = async (key: SeriesKey, day: string, s: PublicSession) => {
      const k = key === "holiday" ? `holiday:${day}` : key;
      if (alloc.has(k)) return alloc.get(k)!;
      const span = key === "holiday" ? [day, day] : [days.find((x) => x.key === key)!.day, days.filter((x) => x.key === key).at(-1)!.day];
      const [a] = await tx<{ id: string }[]>`insert into allocation (organization_id, plan_id, space_id, kind, title, weekday, start_time, end_time, valid_from, valid_until, ticket_series_id)
        values (${orgId}, ${plan.id}, ${rink.id}, 'public', ${key === "holiday" ? s.title : SERIES_DEFAULTS[key].name}, ${weekdayOf(day)}, ${hhmm(s.startMin)}, ${hhmm(s.endMin)}, ${span[0]}, ${span[1]}, ${series[key]})
        returning id`;
      alloc.set(k, a.id);
      return a.id;
    };
    const rows: { a: string; day: string; start: string; end: string; title: string; closed: string | null }[] = [];
    for (const x of days) rows.push({ a: await allocFor(x.key, x.day, x.s), day: x.day, start: hhmm(x.s.startMin), end: hhmm(x.s.endMin), title: x.s.title, closed: CLOSED[x.day] ?? null });
    await tx`
      insert into scheduled_session (organization_id, allocation_id, space_id, title, starts_at, ends_at, status, cancelled_reason)
      select ${orgId}, r.a, ${rink.id}, r.title, st, en,
        (case when r.closed is not null then 'cancelled' when en < now() then 'completed' else 'confirmed' end)::session_status, r.closed
      from json_to_recordset(${JSON.stringify(rows)}::json) as r(a uuid, day date, start time, "end" time, title text, closed text)
      cross join lateral (select (r.day + r.start) at time zone ${org.tz} as st, (r.day + r."end") at time zone ${org.tz} as en) t
      where ${notClosed(tx`${rink.id}::uuid`, tx`st`, tx`en`, tx)}`;
    made = true;
  });
  if (made) await makeRoom(orgId);
}

/** Moves clashing sample blocks on the main rink, then cancels any sample session still overlapping public skating. */
export async function makeRoom(orgId: string) {
  await sql.begin(async (tx) => {
    for (const m of MOVES) {
      const moved = await tx<{ id: string }[]>`
        update allocation a set start_time = ${m.to}::time, end_time = ${m.to}::time + (a.end_time - a.start_time)
        from allocation_plan p, space sp
        where p.id = a.plan_id and p.organization_id = ${orgId} and p.name = ${SAMPLE_PLAN} and sp.id = a.space_id
          and (sp.name = 'Main rink' or sp.parent_space_id in (select id from space where name = 'Main rink'))
          and a.weekday = ${m.weekday} and a.start_time = ${m.from}::time
        returning a.id`;
      const delta = `${m.to}:00`;
      for (const a of moved) {
        await tx`update scheduled_session set starts_at = starts_at + (${delta}::time - ${m.from}::time),
            ends_at = ends_at + (${delta}::time - ${m.from}::time),
            activation_cutoff_at = activation_cutoff_at + (${delta}::time - ${m.from}::time)
          where allocation_id = ${a.id}`;
      }
    }
    await tx`
      update scheduled_session x set status = 'cancelled', cancelled_reason = 'Ice given to holiday public skating'
      from allocation xa, allocation_plan xp
      where xa.id = x.allocation_id and xp.id = xa.plan_id and xp.organization_id = ${orgId} and xp.name = ${SAMPLE_PLAN} and x.status <> 'cancelled'
        and exists (select 1 from scheduled_session p join allocation pa on pa.id = p.allocation_id
          where pa.kind = 'public' and p.status <> 'cancelled' and p.organization_id = ${orgId}
            and (x.space_id = p.space_id or x.space_id in (select id from space where parent_space_id = p.space_id))
            and x.starts_at < p.ends_at and x.ends_at > p.starts_at)`;
  });
}

export type PublicSkate = PublicSession & { sessionId: string; status: string; reason: string | null; seatsLeft: number; admissionCents: number; rentalCents: number; ended: boolean };

const dollars = (c: number) => (c % 100 ? `$${(c / 100).toFixed(2)}` : `$${c / 100}`);

/** Public skates from the schedule, with effective prices and seats left. */
export async function publicSkates(orgId: string, from: string, days: number): Promise<PublicSkate[]> {
  if (!UUID.test(orgId)) return [];
  await ensurePublicSchedule(orgId);
  const rows = await sql<{ sessionId: string; title: string; day: string; startMin: number; endMin: number; status: string; reason: string | null;
    series: string; admission: number; rental: number; capacity: number; sold: number; ended: boolean }[]>`
    select s.id as "sessionId", s.title, s.status::text as status, s.cancelled_reason as reason, ts.key as series, s.ends_at <= now() as ended,
      to_char(s.starts_at at time zone o.timezone, 'YYYY-MM-DD') as day,
      (extract(hour from s.starts_at at time zone o.timezone) * 60 + extract(minute from s.starts_at at time zone o.timezone))::int as "startMin",
      (extract(hour from s.ends_at at time zone o.timezone) * 60 + extract(minute from s.ends_at at time zone o.timezone))::int as "endMin",
      coalesce(ov.admission_cents, ts.admission_cents) as admission, coalesce(ov.rental_cents, ts.rental_cents) as rental,
      coalesce(ov.capacity, ts.capacity) as capacity, ${soldSql(sql`s.id`)} as sold
    from scheduled_session s join allocation a on a.id = s.allocation_id join ticket_series ts on ts.id = a.ticket_series_id
    join organization o on o.id = s.organization_id left join ticket_override ov on ov.session_id = s.id
    where a.kind = 'public' and s.organization_id = ${orgId}
      and (s.starts_at at time zone o.timezone)::date between ${from}::date and ${from}::date + ${days - 1}::int
    order by s.starts_at`;
  return rows.map((r) => {
    const def = publicDay(r.day).find((x) => x.kind === "skate" && x.startMin === r.startMin);
    return {
      id: `pub-${r.sessionId}`, sessionId: r.sessionId, day: r.day, startMin: r.startMin, endMin: r.endMin, kind: "skate" as const, title: r.title,
      note: r.status === "cancelled" ? r.reason ?? "Cancelled" : def?.note, status: r.status, reason: r.reason, ended: r.ended,
      price: r.status === "cancelled" ? undefined : `${dollars(r.admission)} · ${dollars(r.rental)} rental`,
      seatsLeft: Math.max(0, r.capacity - r.sold), admissionCents: r.admission, rentalCents: r.rental,
    };
  });
}

/** The next public skate that hasn't ended, from the schedule. */
export async function nextPublicSkateFromDb(orgId: string, today: string, minute = 0) {
  const skates = await publicSkates(orgId, today, 21);
  return skates.find((s) => s.status !== "cancelled" && (s.day > today || s.endMin > minute)) ?? null;
}

/** The club whose public pages these are: the first organization. */
export async function clubOrgId(): Promise<string | null> {
  const [o] = await sql<{ id: string }[]>`select id from organization order by created_at limit 1`;
  return o?.id ?? null;
}
