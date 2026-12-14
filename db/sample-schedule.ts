/**
 * SAMPLE ice plan for the imported teams. TeamSnap gave us rosters but no ice
 * times, so this invents a plausible weekly plan and dates it across the season.
 * Every row it writes hangs off one allocation_plan named SAMPLE_PLAN, so it can
 * be wiped and regenerated: `pnpm db:schedule`. db:import calls it at the end.
 *
 * Layout (all America/New_York):
 *  - Youth teams get two practices a week: one weekend, one weekday. Younger
 *    divisions take the earlier slots. Mite teams share ice, two to a slot,
 *    on the east and west halves.
 *  - Senior league teams play once a week at 9:45 pm, Monday to Thursday.
 *  - Mixed skates (shared ice) run Friday and Sunday at 9:45 pm. They stay tentative
 *    until they have a host and enough sign-ups.
 *  - Off-season groups (spring and summer) get no winter ice.
 *  - Public skating (lib/public-skating.ts) is made too, and blocks that clash with it on
 *    the main rink move later in the day.
 */
import { notClosed } from "../lib/facility-data";
import { assertDevDatabase, sqlClient as sql } from "./client";
import { ensurePublicSchedule, makeRoom } from "../lib/public-skating";

export const SAMPLE_PLAN = "Sample ice plan (generated)";

type Team = { id: string; name: string; division: string; kind: string };
type Block = { teamId: string; title: string; weekday: number; start: string; end: string; space: "main" | "east" | "west"; kind: "program" | "shared" };

const DIVISION_ORDER = ["mite", "squirt", "peewee", "bantam", "midget"];
const divisionRank = (name: string) => {
  const i = DIVISION_ORDER.findIndex((d) => name.toLowerCase().includes(d));
  return i < 0 ? 99 : i;
};
const plus = (hhmm: string, minutes: number) => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = h * 60 + m + minutes;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
const SLOT = 75;
const WEEKDAY_TIMES = ["16:45", "18:00", "19:15", "20:30"];
const WEEKEND_TIMES = ["07:00", "08:15", "09:30", "10:45", "12:00", "13:15", "14:30", "15:45"];
const CLOSED_DAYS = ["2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01"];

export async function clearSampleSchedule() {
  await sql`
    with p as (select id from allocation_plan where name = ${SAMPLE_PLAN}),
    a as (select id from allocation where plan_id in (select id from p)),
    ss as (select id from scheduled_session where allocation_id in (select id from a)),
    d1 as (delete from session_participant where session_id in (select id from ss)),
    d2 as (delete from session_eligible_group where session_id in (select id from ss))
    select 1`;
  await sql`delete from scheduled_session where allocation_id in (select a.id from allocation a join allocation_plan p on p.id = a.plan_id where p.name = ${SAMPLE_PLAN})`;
  await sql`delete from allocation_owner where allocation_id in (select a.id from allocation a join allocation_plan p on p.id = a.plan_id where p.name = ${SAMPLE_PLAN})`;
  await sql`delete from allocation where plan_id in (select id from allocation_plan where name = ${SAMPLE_PLAN})`;
  await sql`delete from allocation_plan where name = ${SAMPLE_PLAN}`;
}

export async function generateSampleSchedule() {
  await assertDevDatabase();
  await clearSampleSchedule();

  const [org] = await sql<{ id: string; tz: string }[]>`select id, timezone as tz from organization limit 1`;
  const [season] = await sql<{ id: string; startsOn: string; endsOn: string }[]>`
    select id, starts_on::text as "startsOn", ends_on::text as "endsOn" from season order by starts_on desc limit 1`;
  if (!org || !season) return { allocations: 0, sessions: 0 };
  const spaces = await sql<{ id: string; name: string }[]>`select id, name from space`;
  const spaceId = (k: Block["space"]) => {
    const s = spaces.find((x) => (k === "main" ? x.name === "Main rink" : x.name.toLowerCase().includes(`${k} half`)));
    if (!s) throw new Error(`No space for ${k}`);
    return s.id;
  };

  const groups = await sql<Team[]>`
    select g.id, g.name, coalesce(p.name, '') as division, g.kind::text as kind
    from person_group g left join person_group p on p.id = g.parent_group_id
    where g.kind in ('team', 'program') and exists (select 1 from group_member m where m.group_id = g.id)`;
  const offSeason = (t: Team) => /spring|summer/i.test(t.name);
  const youth = groups.filter((t) => t.kind === "team" && divisionRank(t.division) < 99)
    .sort((a, b) => divisionRank(a.division) - divisionRank(b.division) || a.name.localeCompare(b.name));
  const mites = youth.filter((t) => divisionRank(t.division) === 0);
  const fullIce = youth.filter((t) => divisionRank(t.division) > 0);

  // Slots ordered by time of day, so the first teams handed out (the youngest) skate earliest.
  const weekend = WEEKEND_TIMES.flatMap((start) => [6, 0].map((weekday) => ({ weekday, start })));
  const weekdays = WEEKDAY_TIMES.flatMap((start) => [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start })));
  const blocks: Block[] = [];
  const take = (pool: { weekday: number; start: string }[]) => {
    const slot = pool.shift();
    if (!slot) throw new Error("Ran out of sample ice slots");
    return slot;
  };
  for (const pool of [weekend, weekdays]) {
    for (let i = 0; i < mites.length; i += 2) {
      const slot = take(pool);
      mites.slice(i, i + 2).forEach((t, j) => blocks.push({ teamId: t.id, title: `${t.name} practice`, ...slot, end: plus(slot.start, SLOT), space: j === 0 ? "east" : "west", kind: "program" }));
    }
    for (const t of fullIce) {
      const slot = take(pool);
      blocks.push({ teamId: t.id, title: `${t.name} practice`, ...slot, end: plus(slot.start, SLOT), space: "main", kind: "program" });
    }
  }

  const adult = groups.filter((t) => divisionRank(t.division) === 99 && !offSeason(t));
  const league = adult.filter((t) => t.kind === "team").sort((a, b) => a.name.localeCompare(b.name));
  league.slice(0, 4).forEach((t, i) => blocks.push({ teamId: t.id, title: `${t.name} league game`, weekday: i + 1, start: "21:45", end: "23:00", space: "main", kind: "program" }));
  for (const t of adult.filter((t) => t.kind === "program")) {
    if (/mixed|shared|stick/i.test(t.name)) {
      for (const weekday of [5, 0]) blocks.push({ teamId: t.id, title: t.name.replace(/^WSC /, ""), weekday, start: "21:45", end: "23:00", space: "main", kind: "shared" });
    } else {
      blocks.push({ teamId: t.id, title: t.name, weekday: 0, start: "20:30", end: "21:45", space: "main", kind: "program" });
    }
  }

  const [plan] = await sql<{ id: string }[]>`
    insert into allocation_plan (organization_id, name, status, starts_on, ends_on, published_at)
    values (${org.id}, ${SAMPLE_PLAN}, 'published', ${season.startsOn}, ${season.endsOn}, now()) returning id`;
  for (const b of blocks) {
    const [a] = await sql<{ id: string }[]>`
      insert into allocation (organization_id, plan_id, space_id, kind, title, weekday, start_time, end_time, valid_from, valid_until)
      values (${org.id}, ${plan.id}, ${spaceId(b.space)}, ${b.kind}, ${b.title}, ${b.weekday}, ${b.start}, ${b.end}, ${season.startsOn}, ${season.endsOn})
      returning id`;
    await sql`insert into allocation_owner (organization_id, allocation_id, group_id) values (${org.id}, ${a.id}, ${b.teamId})`;
  }

  // Date every block across the season. Past sessions are completed; holidays are cancelled.
  await sql`
    insert into scheduled_session (organization_id, allocation_id, space_id, title, starts_at, ends_at, status, capacity,
      min_hosts, min_signups, activation_cutoff_at, cancelled_reason)
    select a.organization_id, a.id, a.space_id, a.title, st, en,
      case when d::date = any(${`{${CLOSED_DAYS.join(",")}}`}::date[]) then 'cancelled'
           when en < now() then 'completed'
           when a.kind = 'shared' then 'tentative' else 'confirmed' end::session_status,
      case when a.kind = 'shared' then 40 end,
      case when a.kind = 'shared' then 1 else 0 end,
      case when a.kind = 'shared' then 10 else 0 end,
      case when a.kind = 'shared' then st - interval '24 hours' end,
      case when d::date = any(${`{${CLOSED_DAYS.join(",")}}`}::date[]) then 'Club closed for the holiday' end
    from allocation a
    cross join generate_series(a.valid_from::timestamp, a.valid_until::timestamp, interval '1 day') d
    cross join lateral (select (d::date + a.start_time) at time zone ${org.tz} as st, (d::date + a.end_time) at time zone ${org.tz} as en) t
    where a.plan_id = ${plan.id} and extract(dow from d) = a.weekday and ${notClosed(sql`a.space_id`, sql`st`, sql`en`)}`;
  await sql`
    insert into session_eligible_group (organization_id, session_id, group_id)
    select s.organization_id, s.id, o.group_id
    from scheduled_session s join allocation a on a.id = s.allocation_id join allocation_owner o on o.allocation_id = a.id
    where a.plan_id = ${plan.id}`;

  // Shared ice: a deterministic spread of sign-ups (3–12% of the group) and one host, so some
  // sessions are short of their minimum. Then apply the activation rule.
  const bucket = (expr: string) => `(('x' || substr(md5(${expr}), 1, 8))::bit(32)::int & 2147483647)`;
  await sql.unsafe(`
    insert into session_participant (organization_id, session_id, person_id, role, status)
    select s.organization_id, s.id, m.person_id, 'participant', case when s.status = 'completed' then 'checked_in' else 'signed_up' end::participant_status
    from scheduled_session s
    join allocation a on a.id = s.allocation_id
    join session_eligible_group e on e.session_id = s.id
    join group_member m on m.group_id = e.group_id
    where a.plan_id = $1 and a.kind = 'shared' and s.status <> 'cancelled'
      and ${bucket("m.person_id::text || s.id::text")} % 100 < 3 + ${bucket("s.id::text")} % 10`, [plan.id]);
  await sql.unsafe(`
    insert into session_participant (organization_id, session_id, person_id, role, status)
    select distinct on (s.id) s.organization_id, s.id, m.person_id, 'host', 'signed_up'
    from scheduled_session s
    join allocation a on a.id = s.allocation_id
    join session_eligible_group e on e.session_id = s.id
    join group_member m on m.group_id = e.group_id
    where a.plan_id = $1 and a.kind = 'shared' and s.status <> 'cancelled' and ${bucket("s.id::text || 'h'")} % 4 <> 0
    order by s.id, ${bucket("m.person_id::text || s.id::text || 'h'")}`, [plan.id]);
  await applyActivationRule(plan.id);
  // Public skating is the club's real schedule: make it (once) and move sample blocks out of its way.
  await ensurePublicSchedule(org.id);
  await makeRoom(org.id);

  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n from scheduled_session s join allocation a on a.id = s.allocation_id where a.plan_id = ${plan.id}`;
  return { allocations: blocks.length, sessions: n };
}

/** Tentative shared sessions confirm once they have enough hosts and sign-ups (and fall back if they lose them). */
export async function applyActivationRule(planId?: string, sessionId?: string) {
  await sql`
    update scheduled_session s set status = case when
        (select count(*) from session_participant p where p.session_id = s.id and p.role = 'host' and p.status = 'signed_up') >= s.min_hosts
        and (select count(*) from session_participant p where p.session_id = s.id and p.role = 'participant' and p.status = 'signed_up') >= s.min_signups
      then 'confirmed' else 'tentative' end::session_status
    where s.status in ('tentative', 'confirmed') and (s.min_hosts > 0 or s.min_signups > 0) and s.ends_at > now()
      and (${sessionId ?? null}::uuid is null or s.id = ${sessionId ?? null}::uuid)
      and (${planId ?? null}::uuid is null or s.allocation_id in (select id from allocation where plan_id = ${planId ?? null}::uuid))`;
}

if (process.argv[1]?.endsWith("sample-schedule.ts")) {
  generateSampleSchedule()
    .then((r) => console.log(`Sample ice plan: ${r.allocations} weekly blocks, ${r.sessions} dated sessions.`))
    .then(() => sql.end())
    .catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
}
