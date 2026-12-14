/**
 * Checks for public session tickets (lib/tickets.ts, lib/public-skating.ts): the tables and
 * permissions, public skating on the rink schedule, the ticket rules, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:tickets:check [schema] [schedule] [rules] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

const personas = async () => {
  const { listPersonas } = await import("../lib/personas");
  return (await listPersonas()).personas.filter((p) => p.personId) as { personId: string; key?: string; label?: string }[];
};

/** The tables exist, default roles hold the new permissions, staff see the Front desk tab, and the change log reads. */
async function schemaChecks() {
  const tables = (await sql<{ t: string }[]>`select table_name t from information_schema.tables where table_schema = 'public'`).map((r) => r.t);
  const want = ["ticket_series", "ticket_override", "ticket_order", "ticket_line"];
  ok("ticket tables exist", want.every((t) => tables.includes(t)), want.filter((t) => !tables.includes(t)).join(","));
  const cols = (await sql<{ c: string }[]>`select column_name c from information_schema.columns where table_name = 'allocation'`).map((r) => r.c);
  ok("allocations can belong to a ticket series", cols.includes("ticket_series_id"));

  const held = async (key: string, perm: string) => (await sql<{ n: number }[]>`select count(*)::int n from role_type r join role_permission p on p.role_type_id = r.id
    where r.key = ${key} and p.permission = ${perm}`)[0].n > 0;
  const exists = async (key: string) => (await sql<{ n: number }[]>`select count(*)::int n from role_type where key = ${key}`)[0].n > 0;
  ok("club admin, club staff and front desk (where it exists) sell tickets", (await held("club_admin", "tickets.sell")) && (await held("club_staff", "tickets.sell"))
    && (!(await exists("front_desk")) || (await held("front_desk", "tickets.sell"))));
  ok("club admin sets ticket prices", await held("club_admin", "tickets.manage"));
  ok("coaches don't sell tickets", !(await held("coach", "tickets.sell")));

  const { tabsFor } = await import("../lib/nav");
  const { can } = await import("../lib/rbac");
  const ps = await personas();
  let staff = 0, other = 0;
  for (const p of ps) {
    const tabs = await tabsFor(p.personId);
    const sells = await can(p.personId, "tickets.sell" as never);
    if (sells) staff += tabs.includes("desk" as never) ? 1 : -100;
    else other += tabs.includes("desk" as never) ? -100 : 1;
  }
  ok("ticket sellers see the Front desk tab, and nobody else does", staff >= 1 && other >= 1, `${staff}/${other}`);

  const { describe } = await import("../lib/roles-admin");
  ok("voiding reads as a sentence", describe({ action: "tickets.void", before: null, after: { code: "ACD3479KQX", title: "Friday night public skating", day: "Fri, Dec 18" } })
    === "voided ticket ACD3479KQX for “Friday night public skating” on Fri, Dec 18");
  ok("a series change reads as a sentence", describe({ action: "tickets.series", before: null, after: { name: "Friday night public skating", changes: "admission $10.00 → $12.00" } })
    === "changed Friday night public skating: admission $10.00 → $12.00");
  ok("an override reads as a sentence", describe({ action: "tickets.override", before: null, after: { title: "Friday night public skating", day: "Fri, Dec 18", changes: "member discount 100% → 50%" } })
    === "changed tickets for “Friday night public skating” on Fri, Dec 18: member discount 100% → 50%");
}

/** Public skating is on the rink schedule, made idempotently, with closed days and room made on the main rink. */
async function scheduleChecks() {
  const PS = await import("../lib/public-skating");
  const { publicDay } = await import("../lib/club");
  const { addDays, nowLocal } = await import("../lib/cal");
  const { SAMPLE_PLAN } = await import("./sample-schedule");
  const [{ org, tz }] = await sql<{ org: string; tz: string }[]>`select id org, timezone tz from organization order by created_at limit 1`;
  const count = async () => JSON.stringify(await sql`select (select count(*)::int from allocation where kind = 'public') a,
    (select count(*)::int from scheduled_session s join allocation a on a.id = s.allocation_id where a.kind = 'public') s,
    (select count(*)::int from ticket_series) t`);
  await PS.ensurePublicSchedule(org);
  const first = await count();
  await PS.ensurePublicSchedule(org);
  ok("making public skating twice changes nothing", (await count()) === first, `${first} vs ${await count()}`);

  const pub = await sql<{ day: string; start: number; status: string; series: string }[]>`
    select to_char(s.starts_at at time zone ${tz}, 'YYYY-MM-DD') as day,
      (extract(hour from s.starts_at at time zone ${tz}) * 60 + extract(minute from s.starts_at at time zone ${tz}))::int as start,
      s.status::text as status, ts.key as series
    from scheduled_session s join allocation a on a.id = s.allocation_id join ticket_series ts on ts.id = a.ticket_series_id where a.kind = 'public'`;
  const { today } = nowLocal();
  let missing = 0, dup = 0;
  for (let i = 0; i < 60; i++) {
    const d = addDays(today, i);
    for (const x of publicDay(d).filter((x) => x.kind === "skate")) {
      const n = pub.filter((p) => p.day === d && p.start === x.startMin).length;
      if (n === 0) missing++;
      if (n > 1) dup++;
    }
  }
  ok("every public skate in the next 60 days is on the schedule once", missing === 0 && dup === 0, `missing ${missing}, duplicated ${dup}`);
  const on = (d: string, start: number) => pub.find((p) => p.day === d && p.start === start);
  ok("Christmas and New Year's Day Friday nights are cancelled", on("2026-12-25", 1230)?.status === "cancelled" && on("2027-01-01", 1230)?.status === "cancelled");
  ok("the Dec 31 holiday afternoon runs", on("2026-12-31", 750)?.status === "confirmed" && on("2026-12-31", 750)?.series === "holiday");
  ok("Dec 26 has the holiday afternoon and no Saturday session", on("2026-12-26", 750)?.series === "holiday" && !on("2026-12-26", 765));
  ok("Friday and Saturday sessions belong to their series", on("2026-12-18", 1230)?.series === "friday" && on("2026-12-19", 765)?.series === "saturday");

  const [clash] = await sql<{ n: number }[]>`
    select count(*)::int n from scheduled_session p join allocation pa on pa.id = p.allocation_id
    join scheduled_session x on (x.space_id = p.space_id or x.space_id in (select id from space where parent_space_id = p.space_id)) and x.id <> p.id and x.starts_at < p.ends_at and x.ends_at > p.starts_at
    join allocation xa on xa.id = x.allocation_id join allocation_plan xp on xp.id = xa.plan_id
    where pa.kind = 'public' and p.status <> 'cancelled' and x.status <> 'cancelled' and xp.name = ${SAMPLE_PLAN}`;
  ok("no sample session on the main rink overlaps public skating", clash.n === 0, String(clash.n));
  const [moved] = await sql<{ n: number }[]>`select count(*)::int n from allocation a join allocation_plan p on p.id = a.plan_id
    where p.name = ${SAMPLE_PLAN} and a.weekday = 6 and a.start_time = '12:00'`;
  ok("the Saturday noon sample block moved", moved.n === 0, String(moved.n));
  const series = await sql<{ key: string; a: number; r: number; d: number; c: number }[]>`
    select key, admission_cents a, rental_cents r, member_discount_pct d, capacity c from ticket_series where organization_id = ${org} order by key`;
  ok("the three series hold the defaults", JSON.stringify(series) === JSON.stringify([
    { key: "friday", a: 1000, r: 400, d: 100, c: 200 }, { key: "holiday", a: 800, r: 400, d: 100, c: 200 }, { key: "saturday", a: 800, r: 400, d: 100, c: 200 }]), JSON.stringify(series));

  const skates = await PS.publicSkates(org, today, 14);
  ok("the Calendar's skates come from the schedule with prices and seats", skates.length > 0 && skates.every((x) => x.sessionId && (x.status === "cancelled" ? !x.price && x.note : x.price) && x.seatsLeft <= 200), JSON.stringify(skates[0]));
  const next = await PS.nextPublicSkateFromDb(org, today, 0);
  ok("the next public skate comes from the schedule", Boolean(next?.sessionId));
}

/** Buying, member prices, capacity, check-in, door sales, voiding and prices, on throwaway sessions and people. */
async function rulesChecks() {
  const T = await import("../lib/tickets");
  const PS = await import("../lib/public-skating");
  const [{ org }] = await sql<{ org: string }[]>`select id org from organization order by created_at limit 1`;
  await PS.ensurePublicSchedule(org);
  const tag = `tickets-check ${Date.now()}`;
  const made = { people: [] as string[], roles: [] as string[], sessions: [] as string[] };
  const started = (await sql<{ t: string }[]>`select now()::text t`)[0].t;
  const [fri] = await sql<{ a: string; space: string; series: string }[]>`select a.id a, a.space_id space, ts.id series from allocation a
    join ticket_series ts on ts.id = a.ticket_series_id where a.organization_id = ${org} and ts.key = 'friday' limit 1`;
  const [before] = await sql<{ a: number; r: number; d: number; c: number }[]>`select admission_cents a, rental_cents r, member_discount_pct d, capacity c from ticket_series where id = ${fri.series}`;
  const person = async (first: string, stage = "lead") => {
    const [p] = await sql<{ id: string }[]>`insert into person (organization_id, first_name, last_name, lifecycle_stage) values (${org}, ${first}, ${tag}, ${stage}::lifecycle_stage) returning id`;
    made.people.push(p.id);
    return p.id;
  };
  const role = async (perms: string[]) => {
    const [r] = await sql<{ id: string }[]>`insert into role_type (organization_id, key, name) values (${org}, ${`${tag}-${made.roles.length}`}, 'Desk') returning id`;
    for (const k of perms) await sql`insert into role_permission (organization_id, role_type_id, permission) values (${org}, ${r.id}, ${k})`;
    made.roles.push(r.id);
    return r.id;
  };
  const session = async (from: string, to: string, status = "confirmed") => {
    const [x] = await sql<{ id: string }[]>`insert into scheduled_session (organization_id, allocation_id, space_id, title, starts_at, ends_at, status)
      values (${org}, ${fri.a}, ${fri.space}, ${`${tag} skate`}, now() + ${from}::interval, now() + ${to}::interval, ${status}::session_status) returning id`;
    made.sessions.push(x.id);
    return x.id;
  };
  const order = async (code: string) => (await sql<{ total: number; status: string; channel: string; email: string | null }[]>`
    select total_cents total, status::text status, channel::text channel, buyer_email email from ticket_order where code = ${code}`)[0];
  const guest = { buyerName: "Test Buyer", buyerEmail: "buyer@example.com", viewerId: null };
  const none = { adults: 0, under4: 0, rentals: 0, members: [] as string[] };
  try {
    const g = await person("Guardian");
    const kid = await person("Kid", "member");
    const outsider = await person("Outsider", "member");
    const staff = await person("Staff");
    const mgr = await person("Manager");
    const nobody = await person("Nobody");
    await sql`insert into guardianship (organization_id, guardian_person_id, minor_person_id) values (${org}, ${g}, ${kid})`;
    const sell = await role(["tickets.sell"]);
    const manage = await role(["tickets.manage"]);
    for (const [p, r] of [[staff, sell], [mgr, manage]]) await sql`insert into role_assignment (organization_id, person_id, role_type_id, starts_on) values (${org}, ${p}, ${r}, '2020-01-01')`;

    const fut = await session("1 day", "1 day 2 hours");
    const other = await session("2 days", "2 days 2 hours");
    const tiny = await session("3 days", "3 days 2 hours");
    const ended = await session("-3 hours", "-1 hour", "completed");
    const off = await session("4 days", "4 days 2 hours", "cancelled");
    await sql`insert into ticket_override (organization_id, session_id, capacity) values (${org}, ${tiny}, 3)`;

    // Buying.
    const b1 = await T.buy({ sessionId: fut, counts: { adults: 2, under4: 1, rentals: 1, members: [] }, ...guest });
    ok("a guest buys", b1.code === "ok" && Boolean(b1.ticket));
    ok("two admissions and a rental, under 4 free", (await order(b1.ticket!))?.total === 2400, String((await order(b1.ticket!))?.total));
    ok("a guest can't claim a member price", (await T.buy({ sessionId: fut, counts: { ...none, members: [kid] }, ...guest })).code === "invalid");
    ok("a member's price needs them in your household", (await T.buy({ sessionId: fut, counts: { ...none, members: [outsider] }, buyerName: "", buyerEmail: "", viewerId: g })).code === "invalid");
    ok("a non-member in your household gets no member price", (await T.buy({ sessionId: fut, counts: { ...none, members: [g] }, buyerName: "", buyerEmail: "", viewerId: g })).code === "invalid");
    ok("21 heads is too many", (await T.buy({ sessionId: fut, counts: { ...none, adults: 21 }, ...guest })).code === "invalid");
    ok("nobody is too few", (await T.buy({ sessionId: fut, counts: none, ...guest })).code === "invalid");
    ok("a guest needs an email", (await T.buy({ sessionId: fut, counts: { ...none, adults: 1 }, ...guest, buyerEmail: "nope" })).code === "invalid");
    ok("a guest needs a name", (await T.buy({ sessionId: fut, counts: { ...none, adults: 1 }, ...guest, buyerName: " " })).code === "invalid");
    ok("negative counts are refused", (await T.buy({ sessionId: fut, counts: { ...none, adults: 2, rentals: -1 }, ...guest })).code === "invalid");
    ok("sales close at the end", (await T.buy({ sessionId: ended, counts: { ...none, adults: 1 }, ...guest })).code === "closed");
    ok("a cancelled session sells nothing", (await T.buy({ sessionId: off, counts: { ...none, adults: 1 }, ...guest })).code === "notfound");
    ok("a malformed session id", (await T.buy({ sessionId: "nope", counts: { ...none, adults: 1 }, ...guest })).code === "notfound");

    // Member price at a 50% override.
    ok("a manager overrides one session", (await T.setOverride(mgr, fut, { memberDiscountPct: 50 })) === "ok");
    const m1 = await T.buy({ sessionId: fut, counts: { ...none, members: [kid] }, buyerName: "", buyerEmail: "", viewerId: g });
    ok("a guardian buys for their member kid at the member price", m1.code === "ok" && (await order(m1.ticket!))?.total === 500, String(m1.ticket && (await order(m1.ticket))?.total));
    ok("the same member can't get the member price twice for one session", (await T.buy({ sessionId: fut, counts: { ...none, members: [kid] }, buyerName: "", buyerEmail: "", viewerId: g })).code === "invalid");
    ok("a NUL in the email is refused, not a crash", (await T.buy({ sessionId: fut, counts: { ...none, adults: 1 }, ...guest, buyerEmail: "a\u0000@b.co" })).code === "invalid");
    const eff = await T.effective(fut);
    ok("the override shows as overridden", eff?.memberDiscountPct === 50 && eff.overridden.discount && !eff.overridden.admission);
    ok("clearing the override falls back to the series", (await T.setOverride(mgr, fut, null)) === "ok" && (await T.effective(fut))?.memberDiscountPct === before.d);
    ok("a non-manager can't override", (await T.setOverride(staff, fut, { memberDiscountPct: 10 })) === "notfound");
    ok("out-of-range values are refused", (await T.setOverride(mgr, fut, { memberDiscountPct: 101 })) === "invalid" && (await T.setOverride(mgr, fut, { capacity: 0 })) === "invalid");

    // Capacity: two buyers race for the last seats.
    const race = await Promise.all([1, 2].map(() => T.buy({ sessionId: tiny, counts: { ...none, adults: 2 }, ...guest })));
    ok("one of two racing buyers is sold out", race.filter((r) => r.code === "ok").length === 1 && race.filter((r) => r.code === "soldout").length === 1, JSON.stringify(race.map((r) => r.code)));
    ok("the headcount never passes capacity", (await T.headcount(tiny)).sold === 2 && (await T.headcount(tiny)).left === 1);

    // The ticket page.
    const view = await T.byCode(b1.ticket!);
    ok("the ticket shows the buyer's first name and never the email", view?.buyerFirstName === "Test" && !JSON.stringify(view).includes("example.com"));
    ok("an unknown code", (await T.byCode("ZZZZZZZZZZ")) === null && (await T.byCode("__proto__")) === null);

    // Front desk.
    ok("only sellers check in", (await T.checkIn(nobody, fut, b1.ticket!)) === null);
    ok("checking in", (await T.checkIn(staff, fut, b1.ticket!))?.result === "ok" && (await order(b1.ticket!))?.status === "checked_in");
    ok("again says already", (await T.checkIn(staff, fut, b1.ticket!))?.result === "already");
    ok("a code for another session", (await T.checkIn(staff, other, m1.ticket!))?.result === "othersession");
    ok("a junk code", (await T.checkIn(staff, fut, "hello"))?.result === "unknown");
    const messy = m1.ticket!.toLowerCase().replace(/(.{5})/, "$1- ");
    ok("codes are read loosely (case, spaces, dashes)", (await T.checkIn(staff, fut, ` ${messy} `))?.result === "ok");
    const door = await T.doorSale(staff, fut, { ...none, adults: 1, rentals: 1 });
    ok("a walk-in is sold at the door and checked in", door.code === "ok" && (await order(door.ticket!))?.status === "checked_in" && (await order(door.ticket!))?.channel === "door");
    ok("a walk-in can't claim member prices", (await T.doorSale(staff, fut, { ...none, members: [kid] })).code === "invalid");
    ok("a non-seller can't sell at the door", (await T.doorSale(nobody, fut, { ...none, adults: 1 })).code === "notfound");
    const found = await T.memberLookup(staff, fut, tag.slice(0, 20));
    ok("member lookup finds members and says who isn't one", found.some((f) => f.id === kid && f.member) && found.some((f) => f.id === g && !f.member));
    ok("a NUL in a desk search finds nobody, not a crash", (await T.memberLookup(staff, fut, "ab\u0000")).length === 0);
    ok("a NUL in a walk-in name is refused, not a crash", (await T.doorSale(staff, fut, { ...none, adults: 1 }, "x\u0000y")).code === "invalid");
    ok("lookup needs two letters and a seller", (await T.memberLookup(staff, fut, "a")).length === 0 && (await T.memberLookup(nobody, fut, tag)).length === 0);
    ok("a member who already has a ticket isn't checked in twice", (await T.memberCheckIn(staff, fut, kid)).code === "invalid");
    const mc = await T.memberCheckIn(staff, fut, outsider);
    ok("a member is checked in at the member price", mc.code === "ok" && (await order(mc.ticket!))?.total === 0);
    ok("but only once per session", (await T.memberCheckIn(staff, fut, outsider)).code === "invalid");
    ok("a non-member can't be checked in as one", (await T.memberCheckIn(staff, fut, g)).code === "invalid");

    // Voiding frees seats.
    const v = await T.buy({ sessionId: fut, counts: { ...none, adults: 3 }, ...guest });
    const soldBefore = (await T.headcount(fut)).sold;
    ok("voiding an unused order", (await T.voidOrder(staff, v.ticket!)) === "ok" && (await T.headcount(fut)).sold === soldBefore - 3);
    ok("a void ticket doesn't check in", (await T.checkIn(staff, fut, v.ticket!))?.result === "void");
    ok("a checked-in order can't be voided", (await T.voidOrder(staff, b1.ticket!)) === "invalid");
    ok("a non-seller can't void", (await T.voidOrder(nobody, m1.ticket!)) === "notfound");

    // Series prices never re-price sold orders.
    ok("a manager changes the Friday price", (await T.setSeries(mgr, "friday", { admissionCents: 1200, rentalCents: before.r, memberDiscountPct: before.d, capacity: before.c })) === "ok");
    ok("new sales use it", (await T.quote(other, { ...none, adults: 1 }, null)) !== "invalid" && (await T.quote(other, { ...none, adults: 1 }, null) as { totalCents: number }).totalCents === 1200);
    ok("sold orders keep their price", (await order(b1.ticket!))?.total === 2400);
    ok("a non-manager can't change a series", (await T.setSeries(staff, "friday", { admissionCents: 1, rentalCents: 1, memberDiscountPct: 1, capacity: 1 })) === "notfound");
    ok("an unknown series", (await T.setSeries(mgr, "__proto__", { admissionCents: 1, rentalCents: 1, memberDiscountPct: 1, capacity: 1 })) === "notfound");
    const list = await T.seriesList(mgr);
    ok("the manager sees the three series", list?.length === 3 && list.some((x) => x.key === "friday" && x.admissionCents === 1200));
    ok("a non-manager sees none", (await T.seriesList(staff)) === null);
    const [log] = await sql<{ v: number; s: number; o: number }[]>`select count(*) filter (where action = 'tickets.void')::int v, count(*) filter (where action = 'tickets.series')::int s,
      count(*) filter (where action = 'tickets.override')::int o from audit_event where actor_person_id = any(${made.people}) and at >= ${started}::timestamptz`;
    ok("voids, series and overrides are logged", log.v === 1 && log.s === 1 && log.o === 2, JSON.stringify(log));
    const desk = await T.deskSessions(staff, (await sql<{ d: string }[]>`select to_char(starts_at at time zone 'America/New_York', 'YYYY-MM-DD') d from scheduled_session where id = ${fut}`)[0].d);
    ok("the desk lists the day's sessions with headcount", Boolean(desk?.some((x) => x.id === fut && x.sold > 0)));
    ok("non-sellers get no desk", (await T.deskSessions(nobody, "2026-12-18")) === null);
  } finally {
    await sql`update ticket_series set admission_cents = ${before.a}, rental_cents = ${before.r}, member_discount_pct = ${before.d}, capacity = ${before.c} where id = ${fri.series}`;
    await sql`delete from audit_event where actor_person_id = any(${made.people}) and at >= ${started}::timestamptz`;
    await sql`delete from ticket_line where order_id in (select id from ticket_order where session_id = any(${made.sessions}))`;
    await sql`delete from ticket_order where session_id = any(${made.sessions})`;
    await sql`delete from ticket_override where session_id = any(${made.sessions})`;
    await sql`delete from scheduled_session where id = any(${made.sessions})`;
    await sql`delete from role_assignment where person_id = any(${made.people})`;
    await sql`delete from role_permission where role_type_id = any(${made.roles})`;
    await sql`delete from role_type where id = any(${made.roles})`;
    await sql`delete from guardianship where guardian_person_id = any(${made.people})`;
    await sql`delete from person where id = any(${made.people})`;
  }
}

/** loadDemo() puts prices back, clears orders, and seeds anonymous demo sales that are the same after every reset. */
async function resetChecks() {
  const T = await import("../lib/tickets");
  const { loadDemo } = await import("../lib/demo-data");
  const { SERIES_DEFAULTS } = await import("../lib/public-skating");
  const counts = async () => JSON.stringify(await sql`select (select count(*)::int from ticket_order) o, (select count(*)::int from ticket_line) l,
    (select coalesce(sum(quantity), 0)::int from ticket_line) q, (select count(*)::int from ticket_override) ov,
    (select string_agg(key || ':' || admission_cents || ':' || member_discount_pct || ':' || capacity, ',' order by key) from ticket_series) s`);
  await loadDemo();
  const series = await sql<{ key: string; a: number; r: number; d: number; c: number }[]>`select key, admission_cents a, rental_cents r, member_discount_pct d, capacity c from ticket_series`;
  ok("series are back to their defaults", series.length >= 3 && series.every((x) => {
    const d = SERIES_DEFAULTS[x.key as keyof typeof SERIES_DEFAULTS];
    return d && d.admissionCents === x.a && d.rentalCents === x.r && d.memberDiscountPct === x.d && d.capacity === x.c;
  }), JSON.stringify(series));
  ok("no overrides", (await sql<{ n: number }[]>`select count(*)::int n from ticket_override`)[0].n === 0);

  const upcoming = await sql<{ id: string; sold: number; cap: number }[]>`
    select s.id, coalesce((select sum(l.quantity) from ticket_line l join ticket_order o on o.id = l.order_id
        where o.session_id = s.id and o.status <> 'void' and l.kind in ('admission', 'member', 'under4')), 0)::int sold, ts.capacity cap
    from scheduled_session s join allocation a on a.id = s.allocation_id join ticket_series ts on ts.id = a.ticket_series_id
    where a.kind = 'public' and s.status = 'confirmed' and s.starts_at > now() and s.starts_at < now() + interval '14 days'`;
  ok("every public session in the next 14 days has 20–60% sold", upcoming.length > 0 && upcoming.every((u) => u.sold >= u.cap * 0.2 && u.sold <= u.cap * 0.6 + 4), JSON.stringify(upcoming.map((u) => u.sold)));
  const past = await sql<{ id: string; n: number; open: number }[]>`
    select s.id, (select count(*)::int from ticket_order o where o.session_id = s.id) n,
      (select count(*)::int from ticket_order o where o.session_id = s.id and o.status <> 'checked_in') open
    from scheduled_session s join allocation a on a.id = s.allocation_id
    where a.kind = 'public' and s.status <> 'cancelled' and s.ends_at <= now() and s.starts_at > now() - interval '14 days'`;
  ok("each public session in the last 14 days has demo sales, all checked in", past.length > 0 && past.every((p) => p.n > 0 && p.open === 0), JSON.stringify(past));
  const [who] = await sql<{ bad: number; people: number; channels: number; future_door: number }[]>`
    select (select count(*)::int from ticket_order where not demo or buyer_name <> 'Demo guest' or buyer_email is not null) bad,
      (select count(*)::int from ticket_order where buyer_person_id is not null or sold_by_person_id is not null or checked_in_by_person_id is not null)
        + (select count(*)::int from ticket_line where person_id is not null or kind = 'member') people,
      (select count(distinct channel)::int from ticket_order) channels,
      (select count(*)::int from ticket_order o join scheduled_session s on s.id = o.session_id where o.channel = 'door' and s.starts_at > now()) future_door`;
  ok("demo orders are anonymous Demo guest orders", who.bad === 0 && who.people === 0, JSON.stringify(who));
  ok("online and door sales both appear, door only once a session has started", who.channels === 2 && who.future_door === 0, JSON.stringify(who));

  const before = await counts();
  await loadDemo();
  ok("the seed is stable across resets", (await counts()) === before, `${before} vs ${await counts()}`);

  // Change things, then reset.
  const [{ admin }] = await sql<{ admin: string }[]>`select ra.person_id admin from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and ra.scope_group_id is null and (ra.ends_on is null or ra.ends_on >= current_date) limit 1`;
  const next = upcoming[0].id;
  await T.buy({ sessionId: next, counts: { adults: 1, under4: 0, rentals: 0, members: [] }, buyerName: "Reset Check", buyerEmail: "reset@example.com", viewerId: null });
  await T.setSeries(admin, "friday", { admissionCents: 1500, rentalCents: 500, memberDiscountPct: 10, capacity: 300 });
  await T.setOverride(admin, next, { capacity: 50 });
  ok("changes were made", (await counts()) !== before);
  await loadDemo();
  ok("loadDemo resets tickets and prices", (await counts()) === before, `${before} vs ${await counts()}`);
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  if (run("schedule")) await scheduleChecks();
  if (run("rules")) await rulesChecks();
  if (run("reset")) await resetChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
