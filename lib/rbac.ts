/**
 * The one permission check. A person may do X when an active role assignment (started,
 * not ended, role not retired) grants X and covers where they're acting:
 * - a role held on a club body (a committee or staff department, see CLUB_BODY_KINDS)
 *   counts as held club-wide, for every permission;
 * - club-wide-only permissions count only when held club-wide;
 * - scopable permissions held on a group cover that group and every group under it;
 *   held club-wide they cover everything.
 * The group tree is walked with `union`, so a loop in parent_group_id can't hang it.
 */
import { sqlClient as sql } from "@/db/client";
import { PERMISSIONS, type PermissionKey } from "./permissions";
import { CLUB_BODY_KINDS } from "./roles-defaults";

const scopable = (p: PermissionKey) => PERMISSIONS.find((x) => x.key === p)?.scopable ?? false;
const bodies = [...CLUB_BODY_KINDS] as string[];

/** Where the person holds the permission: null scope means club-wide. */
async function holdings(personId: string, permission: PermissionKey) {
  const rows = await sql<{ scope: string | null }[]>`
    select distinct case when g.kind::text = any(${bodies}) then null else ra.scope_group_id end as scope
    from role_assignment ra
    join role_type rt on rt.id = ra.role_type_id and rt.retired_at is null
    join role_permission rp on rp.role_type_id = rt.id and rp.permission = ${permission}
    left join person_group g on g.id = ra.scope_group_id
    where ra.person_id = ${personId}
      and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)
      and (ra.scope_group_id is null or ${scopable(permission)} or g.kind::text = any(${bodies}))`;
  return rows.map((r) => r.scope);
}

/** `holdings` for several permissions in one query. For screens that only need "held club-wide?" for a handful of keys. */
export async function holdingsOf(personId: string, permissions: PermissionKey[]): Promise<Map<PermissionKey, (string | null)[]>> {
  const scoped = permissions.filter(scopable) as string[];
  const rows = await sql<{ permission: PermissionKey; scope: string | null }[]>`
    select distinct rp.permission::text as permission, case when g.kind::text = any(${bodies}) then null else ra.scope_group_id end as scope
    from role_assignment ra
    join role_type rt on rt.id = ra.role_type_id and rt.retired_at is null
    join role_permission rp on rp.role_type_id = rt.id and rp.permission::text = any(${permissions as string[]})
    left join person_group g on g.id = ra.scope_group_id
    where ra.person_id = ${personId}
      and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)
      and (ra.scope_group_id is null or rp.permission::text = any(${scoped}) or g.kind::text = any(${bodies}))`;
  const out = new Map<PermissionKey, (string | null)[]>(permissions.map((p) => [p, []]));
  for (const r of rows) out.get(r.permission)?.push(r.scope);
  return out;
}

/** The groups and everything under them. */
export async function descendants(ids: string[]) {
  if (!ids.length) return [];
  const rows = await sql<{ id: string }[]>`
    with recursive down(id) as (
      select unnest(${ids}::uuid[])
      union
      select g.id from person_group g join down on g.parent_group_id = down.id
    ) select id from down`;
  return rows.map((r) => r.id);
}

/**
 * May this person do `permission`? With `groupId`, for that group (scopable permissions);
 * without, club-wide. Club-wide-only permissions ignore `groupId`.
 */
export async function can(personId: string, permission: PermissionKey, groupId?: string): Promise<boolean> {
  const held = await holdings(personId, permission);
  if (held.includes(null)) return true;
  if (!scopable(permission) || !groupId || !held.length) return false;
  const [{ hit }] = await sql<{ hit: boolean }[]>`
    with recursive up(id) as (
      select ${groupId}::uuid
      union
      select g.parent_group_id from person_group g join up on g.id = up.id where g.parent_group_id is not null
    ) select exists (select 1 from up where id = any(${held as string[]}::uuid[])) as hit`;
  return hit;
}

/** Everywhere the permission applies: "club" when held club-wide, else the groups and everything under them. */
export async function groupsWhere(personId: string, permission: PermissionKey): Promise<"club" | string[]> {
  const held = await holdings(personId, permission);
  if (held.includes(null)) return "club";
  return descendants(held as string[]);
}

/** Only the groups the permission is held on (and what's under them), never club-wide. For the Calendar's "you run this". */
export async function groupsHeldOn(personId: string, permission: PermissionKey): Promise<string[]> {
  const held = (await holdings(personId, permission)).filter((x): x is string => x !== null);
  return descendants(held);
}
