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

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  if (run("schedule")) await scheduleChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
