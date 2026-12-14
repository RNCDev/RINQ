/**
 * Default roles and what they may do. The migration that introduced roles
 * (db/migrations/0001_*.sql) applies the same table in SQL for databases that
 * already existed; db/rbac-check.ts checks the two agree.
 */
import type { PermissionKey } from "./permissions";

export const CLUB_ADMIN_KEY = "club_admin";

const CLUB: PermissionKey[] = ["club.view", "people.search", "accounts.view", "messages.inbox", "messages.announce", "messages.moderate"];
const TEAM: PermissionKey[] = ["team.manage", "messages.moderate", "messages.announce"];

/** Role key → its default permissions. A key not listed here gets none. */
export const DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  [CLUB_ADMIN_KEY]: [...CLUB, "roles.manage", "audit.view", "forms.manage", "medical.view", "tickets.sell", "tickets.manage", "accounts.export", "facility.view", "facility.manage"],
  commissioner: CLUB,
  league_owner: CLUB,
  club_staff: [...CLUB, "tickets.sell", "facility.view"],
  board_member: CLUB,
  front_desk: [...CLUB, "tickets.sell", "facility.view"],
  facilities: ["club.view", "facility.view", "facility.manage"],
  team_owner: TEAM,
  team_manager: TEAM,
  program_head: TEAM,
  coach: TEAM,
};

/** Group kinds that count as the club itself for club-wide-only permissions (the Board, Front desk). */
export const CLUB_BODY_KINDS = ["committee", "staff_department"] as const;

export const CLUB_ADMIN = {
  key: CLUB_ADMIN_KEY,
  name: "Club admin",
  tier: "governance",
  description: "Manages roles and who holds them. Built in: it can't be retired.",
};

/** The Facilities role: created when missing, so a club has someone to run work orders and closures. */
export const FACILITIES = { key: "facilities", name: "Facilities", tier: "staff", description: "Runs the building: work orders, readings, closures and locker rooms." };

/**
 * Makes sure an organization has its default roles working. Idempotent, and never undoes
 * an admin's edit: defaults go only to roles with no permissions and no change-log entry.
 * 1. Creates the Club admin role if missing.
 * 2. Gives default roles (DEFAULT_ROLE_PERMISSIONS) their permissions.
 * 3. If nobody holds Club admin, gives it to everyone holding an active governance- or
 *    staff-category role club-wide (no group, or a committee / staff department).
 */
export async function ensureDefaultRoles(orgId: string) {
  const { sqlClient: sql } = await import("@/db/client");
  const bodies = [...CLUB_BODY_KINDS] as string[];
  await sql.begin(async (tx) => {
    await tx`insert into role_type (organization_id, key, name, tier, description, is_system)
      select ${orgId}, ${CLUB_ADMIN.key}, ${CLUB_ADMIN.name}, ${CLUB_ADMIN.tier}, ${CLUB_ADMIN.description}, true
      where not exists (select 1 from role_type where organization_id = ${orgId} and key = ${CLUB_ADMIN.key})`;
    await tx`insert into role_type (organization_id, key, name, tier, description, is_system)
      select ${orgId}, ${FACILITIES.key}, ${FACILITIES.name}, ${FACILITIES.tier}, ${FACILITIES.description}, false
      where not exists (select 1 from role_type where organization_id = ${orgId} and key = ${FACILITIES.key})`;
    const pairs = Object.entries(DEFAULT_ROLE_PERMISSIONS).flatMap(([key, ps]) => ps.map((p) => [key, p]));
    await tx`insert into role_permission (organization_id, role_type_id, permission)
      select r.organization_id, r.id, d.permission
      from role_type r
      join (select * from unnest(${pairs.map((x) => x[0])}::text[], ${pairs.map((x) => x[1])}::text[]) as t(key, permission)) d on d.key = r.key
      where r.organization_id = ${orgId}
        and not exists (select 1 from role_permission x where x.role_type_id = r.id)
        and not exists (select 1 from audit_event e where e.entity_id = r.id)`;
    await tx`insert into role_assignment (organization_id, person_id, role_type_id, starts_on)
      select distinct a.organization_id, a.person_id, admin.id, current_date
      from role_assignment a
      join role_type t on t.id = a.role_type_id
      left join person_group g on g.id = a.scope_group_id
      join role_type admin on admin.organization_id = a.organization_id and admin.key = ${CLUB_ADMIN.key}
      where a.organization_id = ${orgId}
        and t.tier in ('governance', 'staff') and t.retired_at is null
        and (a.scope_group_id is null or g.kind::text = any(${bodies}))
        and a.starts_on <= current_date and (a.ends_on is null or a.ends_on >= current_date)
        and not exists (select 1 from role_assignment x where x.role_type_id = admin.id
          and x.starts_on <= current_date and (x.ends_on is null or x.ends_on >= current_date))`;
  });
}
