/** Read models for the signed-in person's home page. */
import { sqlClient as sql } from "@/db/client";
import { groupsWhere } from "./rbac";

/** A role the person holds now. `category` only sorts and colors it; permissions decide access. */
export type MyRole = { role: string; category: string | null; scope: string | null; scopeId: string | null };
export async function myRoles(personId: string) {
  return sql<MyRole[]>`
    select rt.name as role, rt.tier as category, g.name as scope, g.id as "scopeId"
    from role_assignment ra
    join role_type rt on rt.id = ra.role_type_id and rt.retired_at is null
    left join person_group g on g.id = ra.scope_group_id
    where ra.person_id = ${personId} and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)
    order by case rt.tier when 'governance' then 0 when 'staff' then 1 when 'volunteer' then 2 else 3 end, rt.name, g.name`;
}

export type TeamSpot = { team: string; teamId: string; parent: string | null; jersey: string | null; position: string | null; rosterSize: number };
export async function myTeams(personId: string) {
  return sql<TeamSpot[]>`
    select t.name as team, t.id as "teamId", pg.name as parent, gm.jersey_number as jersey, gm.position,
      (select count(*)::int from group_member x where x.group_id = t.id) as "rosterSize"
    from group_member gm
    join person_group t on t.id = gm.group_id
    left join person_group pg on pg.id = t.parent_group_id
    where gm.person_id = ${personId} and t.kind in ('team', 'program', 'level')
    order by pg.name nulls first, t.name`;
}

export type Kid = { id: string; firstName: string; name: string; age: number | null; teams: string | null; division: string | null; coGuardians: string | null };
export async function kids(personId: string) {
  return sql<Kid[]>`
    select k.id, coalesce(k.preferred_name, k.first_name) as "firstName", k.first_name || ' ' || k.last_name as name,
      (select pg.name from group_member gm join person_group t on t.id = gm.group_id join person_group pg on pg.id = t.parent_group_id
        where gm.person_id = k.id and t.kind = 'team' order by t.name limit 1) as division,
      date_part('year', age(k.date_of_birth))::int as age,
      (select string_agg(t.name, ' · ' order by t.name) from group_member gm join person_group t on t.id = gm.group_id where gm.person_id = k.id) as teams,
      (select string_agg(o.first_name || ' ' || o.last_name, ', ') from guardianship g2 join person o on o.id = g2.guardian_person_id
        where g2.minor_person_id = k.id and g2.guardian_person_id <> ${personId} and g2.ended_at is null) as "coGuardians"
    from guardianship g
    join person k on k.id = g.minor_person_id
    where g.guardian_person_id = ${personId} and g.ended_at is null
    order by k.date_of_birth nulls last`;
}

export type Account = { household: string; account: string; standing: string; balanceCents: number; members: number };
export async function accounts(personId: string) {
  return sql<Account[]>`
    select h.name as household, ba.name as account, ba.standing::text,
      ((select coalesce(sum(amount_cents), 0) from charge where billing_account_id = ba.id and status = 'posted')
       - (select coalesce(sum(amount_cents), 0) from payment where billing_account_id = ba.id and status = 'succeeded'))::int as "balanceCents",
      (select count(*)::int from household_member x where x.household_id = h.id) as members
    from household_member hm
    join household h on h.id = hm.household_id
    join billing_account ba on ba.household_id = h.id
    where hm.person_id = ${personId}`;
}

export type ManagedTeam = { team: string; teamId: string; roles: string; players: number; minors: number; withGuardian: number };
/** Teams the person may run (team.manage), including the teams under a division they run. */
export async function managedTeams(personId: string) {
  const where = await groupsWhere(personId, "team.manage");
  if (where !== "club" && where.length === 0) return [];
  const ids = where === "club" ? null : where;
  return sql<ManagedTeam[]>`
    with recursive up(team_id, group_id) as (
      select t.id, t.id from person_group t
      where t.kind in ('team', 'program', 'level') and t.organization_id = (select organization_id from person where id = ${personId})
        and (${ids}::uuid[] is null or t.id = any(${ids}::uuid[]))
      union
      select up.team_id, g.parent_group_id from up join person_group g on g.id = up.group_id where g.parent_group_id is not null
    )
    select t.name as team, t.id as "teamId",
      (select string_agg(distinct rt.name, ', ') from role_assignment ra
        join role_type rt on rt.id = ra.role_type_id and rt.retired_at is null
        join role_permission rp on rp.role_type_id = rt.id and rp.permission = 'team.manage'
        where ra.person_id = ${personId} and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)
          and (ra.scope_group_id is null or ra.scope_group_id in (select group_id from up where up.team_id = t.id))) as roles,
      (select count(*)::int from group_member gm where gm.group_id = t.id) as players,
      (select count(*)::int from group_member gm join person p on p.id = gm.person_id
        where gm.group_id = t.id and (p.date_of_birth > current_date - interval '18 years'
          or exists (select 1 from guardianship g where g.minor_person_id = p.id))) as minors,
      (select count(distinct gm.person_id)::int from group_member gm join guardianship g on g.minor_person_id = gm.person_id
        where gm.group_id = t.id) as "withGuardian"
    from person_group t
    where t.id in (select team_id from up)
    order by t.name`;
}

export type ClubStats = { people: number; minors: number; households: number; teams: number; rosterSpots: number };
export async function clubStats(organizationId: string) {
  const [row] = await sql<ClubStats[]>`
    select
      (select count(*)::int from person where organization_id = ${organizationId}) as people,
      (select count(*)::int from person p where organization_id = ${organizationId} and (p.date_of_birth > current_date - interval '18 years'
        or exists (select 1 from guardianship g where g.minor_person_id = p.id))) as minors,
      (select count(*)::int from household where organization_id = ${organizationId}) as households,
      (select count(*)::int from person_group where organization_id = ${organizationId} and kind = 'team') as teams,
      (select count(*)::int from group_member where organization_id = ${organizationId}) as "rosterSpots"`;
  return row;
}

export type Division = { name: string; teams: number; players: number };
export async function divisions(organizationId: string) {
  return sql<Division[]>`
    select coalesce(p.name, 'Other') as name, count(distinct t.id)::int as teams, count(gm.id)::int as players
    from person_group t
    left join person_group p on p.id = t.parent_group_id
    left join group_member gm on gm.group_id = t.id
    left join person m on m.id = gm.person_id
    where t.organization_id = ${organizationId} and t.kind in ('team', 'program') and t.parent_group_id is not null
    group by p.name
    order by avg(date_part('year', age(m.date_of_birth))) nulls last, p.name`;
}

export async function organizationName(organizationId: string) {
  const [row] = await sql<{ name: string }[]>`select name from organization where id = ${organizationId}`;
  return row?.name ?? "";
}

/** Minors on a roster with no guardian on file: a gap club staff should close. */
export async function minorsWithoutGuardian(organizationId: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(distinct p.id)::int as n
    from group_member gm join person p on p.id = gm.person_id
    where gm.organization_id = ${organizationId}
      and p.date_of_birth > current_date - interval '18 years'
      and not exists (select 1 from guardianship g where g.minor_person_id = p.id and g.ended_at is null)`;
  return row?.n ?? 0;
}

/** The people in your household(s), for the avatar stack. */
export async function householdPeople(personId: string) {
  return sql<{ id: string; firstName: string; lastName: string; relationship: string }[]>`
    select distinct on (p.id) p.id, coalesce(p.preferred_name, p.first_name) as "firstName", p.last_name as "lastName", hm2.relationship::text as relationship
    from household_member hm
    join household_member hm2 on hm2.household_id = hm.household_id
    join person p on p.id = hm2.person_id
    where hm.person_id = ${personId}
    order by p.id`;
}

export type RosterRow = { id: string; name: string; jersey: string | null; position: string | null; minor: boolean; guardians: string | null };
/** A team's roster, with guardian names for minors. */
export async function roster(teamId: string) {
  return sql<RosterRow[]>`
    select p.id, coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name as name, gm.jersey_number as jersey, gm.position,
      (p.date_of_birth > current_date - interval '18 years' or exists (select 1 from guardianship g where g.minor_person_id = p.id)) as minor,
      (select string_agg(o.first_name || ' ' || o.last_name, ', ' order by o.last_name) from guardianship g join person o on o.id = g.guardian_person_id
        where g.minor_person_id = p.id and g.ended_at is null) as guardians
    from group_member gm join person p on p.id = gm.person_id
    where gm.group_id = ${teamId}
    order by nullif(regexp_replace(coalesce(gm.jersey_number, ''), '\\D', '', 'g'), '')::int nulls last, p.last_name`;
}

export type PersonHit = { id: string; name: string; age: number | null; teams: string | null; household: string | null };
/** Staff people search: first, last or preferred name, case-insensitive; at most 25. */
export async function searchPeople(organizationId: string, q: string) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 3);
  if (!words.length) return [];
  const like = words.map((w) => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  return sql<PersonHit[]>`
    select p.id, coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name as name, date_part('year', age(p.date_of_birth))::int as age,
      (select string_agg(t.name, ' · ' order by t.name) from group_member gm join person_group t on t.id = gm.group_id where gm.person_id = p.id) as teams,
      (select h.name from household_member hm join household h on h.id = hm.household_id where hm.person_id = p.id order by h.created_at limit 1) as household
    from person p
    where p.organization_id = ${organizationId}
      and lower(coalesce(p.preferred_name, '') || ' ' || p.first_name || ' ' || p.last_name) like all(${like}::text[])
    order by p.last_name, p.first_name
    limit 25`;
}

/** House accounts with money owed: how many, and the total. */
export async function accountsOwing(organizationId: string) {
  const [row] = await sql<{ n: number; cents: number }[]>`
    select count(*)::int as n, coalesce(sum(bal), 0)::int as cents from (
      select (select coalesce(sum(amount_cents), 0) from charge where billing_account_id = ba.id and status = 'posted')
           - (select coalesce(sum(amount_cents), 0) from payment where billing_account_id = ba.id and status = 'succeeded') as bal
      from billing_account ba where ba.organization_id = ${organizationId}) x
    where bal > 0`;
  return row;
}
