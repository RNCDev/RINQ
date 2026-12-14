/** Read models for the schedule page: My week and By team. Times are in the club's time zone. */
import { sqlClient as sql } from "@/db/client";
import { groupsHeldOn } from "./rbac";

export type CalSession = {
  id: string;
  title: string;
  day: string; // YYYY-MM-DD, local
  startMin: number; // minutes after local midnight
  endMin: number;
  status: "tentative" | "confirmed" | "cancelled" | "completed";
  kind: string | null; // allocation kind
  space: string;
  division: string | null; // parent of the first eligible group, for colour
  team: string | null; // first eligible group
  cancelledReason: string | null;
  minHosts: number;
  minSignups: number;
  signups: number;
  hosts: number;
  past: boolean;
  startsAt: Date;
  /** Your sessions only: why it is on your calendar: "you", "manage", or a kid's person id. */
  why: string[];
  mine: { participant: boolean; host: boolean };
  /** The locker room your team (or your kid's) has, or the session's own for a contract rental. Null when none or for the whole rink. */
  locker: string | null;
};

const tz = sql`(select timezone from organization where id = s.organization_id)`;

const columns = sql`
  s.id, s.title, s.starts_at as "startsAt", s.status::text as status, a.kind::text as kind, sp.name as space,
  s.cancelled_reason as "cancelledReason", s.min_hosts as "minHosts", s.min_signups as "minSignups",
  to_char(s.starts_at at time zone ${tz}, 'YYYY-MM-DD') as day,
  (extract(hour from s.starts_at at time zone ${tz}) * 60 + extract(minute from s.starts_at at time zone ${tz}))::int as "startMin",
  (extract(hour from s.ends_at at time zone ${tz}) * 60 + extract(minute from s.ends_at at time zone ${tz}))::int as "endMin",
  s.ends_at < now() as past,
  -- Sign-ups and hosts are a shared-skate idea; team sessions' rows hold RSVP answers instead.
  (select count(*)::int from session_participant p where p.session_id = s.id and a.kind = 'shared' and p.role = 'participant' and p.status in ('signed_up', 'checked_in')) as signups,
  (select count(*)::int from session_participant p where p.session_id = s.id and a.kind = 'shared' and p.role = 'host' and p.status in ('signed_up', 'checked_in')) as hosts,
  (select g.name from session_eligible_group e join person_group g on g.id = e.group_id where e.session_id = s.id order by g.name limit 1) as team,
  (select pg.name from session_eligible_group e join person_group g on g.id = e.group_id join person_group pg on pg.id = g.parent_group_id
    where e.session_id = s.id order by g.name limit 1) as division`;

/** Local days [from, from + days) as timestamptz bounds. */
const inRange = (from: string, days: number, orgId: string) => sql`
  s.organization_id = ${orgId}
  and s.starts_at >= (${from}::date)::timestamp at time zone (select timezone from organization where id = ${orgId})
  and s.starts_at < (${from}::date + ${days}::int)::timestamp at time zone (select timezone from organization where id = ${orgId})`;
const inWeek = (monday: string, orgId: string) => inRange(monday, 7, orgId);

export const myWeek = (personId: string, orgId: string, monday: string) => mySessions(personId, orgId, monday, 7);

/** Sessions for you, your kids (by guardianship) and the teams you run, over a span of local days. */
export async function mySessions(personId: string, orgId: string, from: string, days: number) {
  // Teams you run: held on a team or division, never club-wide (that would mark every session).
  const run = await groupsHeldOn(personId, "team.manage");
  return sql<CalSession[]>`
    with why as (
      select gm.group_id, 'you' as why, 0 as ord from group_member gm where gm.person_id = ${personId}
      union all
      select gm.group_id, k.id::text, 1 from guardianship g
        join person k on k.id = g.minor_person_id
        join group_member gm on gm.person_id = k.id
        where g.guardian_person_id = ${personId} and g.ended_at is null
      union all
      select unnest(${run}::uuid[]), 'manage', 2
    )
    select ${columns},
      array(select w.why from why w join session_eligible_group e on e.group_id = w.group_id
            where e.session_id = s.id group by w.why order by min(w.ord), w.why) as why,
      json_build_object(
        'participant', exists (select 1 from session_participant p where p.session_id = s.id and p.person_id = ${personId} and p.role = 'participant' and p.status in ('signed_up', 'checked_in')),
        'host', exists (select 1 from session_participant p where p.session_id = s.id and p.person_id = ${personId} and p.role = 'host' and p.status in ('signed_up', 'checked_in'))
      ) as mine,
      (select lr.name from locker_assignment l join space lr on lr.id = l.space_id
        where l.session_id = s.id and (l.group_id is null or l.group_id in (select w.group_id from why w)) order by lr.name limit 1) as locker
    from scheduled_session s
    join space sp on sp.id = s.space_id
    left join allocation a on a.id = s.allocation_id
    where ${inRange(from, days, orgId)}
      and (exists (select 1 from session_eligible_group e join why w on w.group_id = e.group_id where e.session_id = s.id)
           or exists (select 1 from session_participant p where p.session_id = s.id and p.person_id = ${personId}))
    order by s.starts_at, s.title`;
}

/** One team's week, or the whole rink when teamId is null. */
export async function teamWeek(orgId: string, monday: string, teamId: string | null) {
  return sql<CalSession[]>`
    select ${columns}, '{}'::text[] as why, json_build_object('participant', false, 'host', false) as mine,
      (select lr.name from locker_assignment l join space lr on lr.id = l.space_id
        where ${teamId}::uuid is not null and l.session_id = s.id and (l.group_id is null or l.group_id = ${teamId}::uuid) order by lr.name limit 1) as locker
    from scheduled_session s
    join space sp on sp.id = s.space_id
    left join allocation a on a.id = s.allocation_id
    where ${inWeek(monday, orgId)}
      and (${teamId}::uuid is null or exists (select 1 from session_eligible_group e where e.session_id = s.id and e.group_id = ${teamId}::uuid))
    order by s.starts_at, s.title`;
}

export type ScheduledTeam = { id: string; name: string; division: string | null; mine: boolean };
/** Teams and programs that have ice, grouped by division. `mine` = you, your kids, or a team you run. */
export async function scheduledTeams(orgId: string, personId: string) {
  return sql<ScheduledTeam[]>`
    select g.id, g.name, pg.name as division,
      (exists (select 1 from group_member gm where gm.group_id = g.id and gm.person_id = ${personId})
       or exists (select 1 from group_member gm join guardianship gu on gu.minor_person_id = gm.person_id
                  where gm.group_id = g.id and gu.guardian_person_id = ${personId} and gu.ended_at is null)
       or exists (select 1 from role_assignment ra where ra.scope_group_id = g.id and ra.person_id = ${personId})) as mine
    from person_group g
    left join person_group pg on pg.id = g.parent_group_id
    where g.organization_id = ${orgId}
      and exists (select 1 from session_eligible_group e where e.group_id = g.id)
    order by (select min(s.starts_at::time) from session_eligible_group e join scheduled_session s on s.id = e.session_id where e.group_id = g.id) is null,
      pg.name, g.name`;
}

export type WeeklyBlock = { weekday: number; start: string; end: string; space: string; kind: string; title: string };
/** The recurring blocks a team owns in the published plan. */
export async function teamBlocks(teamId: string) {
  return sql<WeeklyBlock[]>`
    select a.weekday, to_char(a.start_time, 'HH24:MI') as start, to_char(a.end_time, 'HH24:MI') as "end",
      sp.name as space, a.kind::text as kind, a.title
    from allocation_owner o
    join allocation a on a.id = o.allocation_id
    join allocation_plan p on p.id = a.plan_id
    join space sp on sp.id = a.space_id
    where o.group_id = ${teamId} and p.status = 'published' and current_date <= a.valid_until
    order by (a.weekday + 6) % 7, a.start_time`;
}

/** May this person sign up for this session? (They belong to an eligible group, and it's shared ice that hasn't started.) */
export async function canSignUp(personId: string, sessionId: string) {
  const [r] = await sql<{ ok: boolean }[]>`
    select exists (
      select 1 from scheduled_session s
      join allocation a on a.id = s.allocation_id
      join session_eligible_group e on e.session_id = s.id
      join group_member gm on gm.group_id = e.group_id
      where s.id = ${sessionId} and gm.person_id = ${personId}
        and a.kind = 'shared' and s.status in ('tentative', 'confirmed') and s.starts_at > now()
    ) as ok`;
  return r?.ok ?? false;
}

export type CalClosure = { id: string; day: string; startMin: number; endMin: number; space: string; reason: string };
/** Closures of the ice over a span of local days, one block per day (clipped to it). Open-ended ones run to the end of the span. */
export async function iceClosures(orgId: string, from: string, days: number) {
  return sql<CalClosure[]>`
    with o as (select timezone tz from organization where id = ${orgId}),
    d as (select (${from}::date + i) as day from generate_series(0, ${days}::int - 1) i),
    c as (
      select c.id, sp.name as space, c.reason, c.starts_at, coalesce(c.ends_at, 'infinity'::timestamptz) as ends_at
      from closure c join space sp on sp.id = c.space_id join space_type t on t.id = sp.space_type_id
      where c.organization_id = ${orgId} and t.key in ('rink', 'half_rink'))
    select c.id, to_char(d.day, 'YYYY-MM-DD') as day, c.space, c.reason,
      case when c.starts_at <= (d.day::timestamp at time zone o.tz) then 0
        else (extract(hour from c.starts_at at time zone o.tz) * 60 + extract(minute from c.starts_at at time zone o.tz))::int end as "startMin",
      case when c.ends_at >= ((d.day + 1)::timestamp at time zone o.tz) then 1440
        else (extract(hour from c.ends_at at time zone o.tz) * 60 + extract(minute from c.ends_at at time zone o.tz))::int end as "endMin"
    from c cross join d cross join o
    where c.starts_at < ((d.day + 1)::timestamp at time zone o.tz) and c.ends_at > (d.day::timestamp at time zone o.tz)
    order by d.day, "startMin"`;
}
