/**
 * Default roles and what they may do. The migration that introduced roles
 * (db/migrations/0001_*.sql) applies the same table in SQL for databases that
 * already existed; db/rbac-check.ts checks the two agree.
 */
import type { PermissionKey } from "./permissions";

export const CLUB_ADMIN_KEY = "club_admin";

const CLUB: PermissionKey[] = ["club.view", "people.search", "accounts.view"];
const TEAM: PermissionKey[] = ["team.manage"];

/** Role key → its default permissions. A key not listed here gets none. */
export const DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  [CLUB_ADMIN_KEY]: [...CLUB, "roles.manage", "audit.view"],
  commissioner: CLUB,
  league_owner: CLUB,
  club_staff: CLUB,
  board_member: CLUB,
  front_desk: CLUB,
  team_owner: TEAM,
  team_manager: TEAM,
  program_head: TEAM,
  coach: TEAM,
};

/** Group kinds that count as the club itself for club-wide-only permissions (the Board, Front desk). */
export const CLUB_BODY_KINDS = ["committee", "staff_department"] as const;
