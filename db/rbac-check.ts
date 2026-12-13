/**
 * Checks for roles and permissions (lib/rbac.ts, lib/roles-defaults.ts, lib/roles-admin.ts).
 * Runs against rinq_dev only. Each section cleans up what it creates.
 *   pnpm db:rbac:check
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

async function perms(key: string) {
  const rows = await sql<{ permission: string }[]>`
    select rp.permission from role_permission rp join role_type rt on rt.id = rp.role_type_id
    where rt.key = ${key} order by 1`;
  return rows.map((r) => r.permission).join(",");
}

async function schemaChecks() {
  const tables = await sql<{ t: string }[]>`select table_name t from information_schema.tables where table_name in ('role_permission', 'audit_event')`;
  ok("role_permission and audit_event exist", tables.length === 2, tables.map((x) => x.t).join(","));
  const cols = await sql<{ c: string }[]>`select table_name || '.' || column_name c from information_schema.columns
    where (table_name = 'role_type' and column_name in ('is_system', 'retired_at'))
       or (table_name = 'role_assignment' and column_name in ('created_by_person_id', 'ended_by_person_id'))`;
  ok("new role columns exist", cols.length === 4, cols.map((x) => x.c).join(","));
  if (tables.length < 2 || cols.length < 4) return;

  const [orgs] = await sql<{ n: number; admins: number }[]>`
    select (select count(*)::int from organization) n,
      (select count(*)::int from role_type where key = 'club_admin' and is_system) admins`;
  ok("a system Club admin role per organization", orgs.admins === orgs.n, JSON.stringify(orgs));
  ok("Club admin permissions", (await perms("club_admin")) === "accounts.view,audit.view,club.view,people.search,roles.manage", await perms("club_admin"));
  const [hasCommissioner] = await sql<{ n: number }[]>`select count(*)::int n from role_type where key = 'commissioner'`;
  if (hasCommissioner.n) ok("commissioner permissions", (await perms("commissioner")) === "accounts.view,club.view,people.search", await perms("commissioner"));
  const [hasTm] = await sql<{ n: number }[]>`select count(*)::int n from role_type where key = 'team_manager'`;
  if (hasTm.n) ok("team manager permissions", (await perms("team_manager")) === "team.manage", await perms("team_manager"));
  ok("player has no permissions", (await perms("player")) === "");
  const [adm] = await sql<{ n: number }[]>`
    select count(*)::int n from role_assignment ra join role_type rt on rt.id = ra.role_type_id
    where rt.key = 'club_admin' and ra.scope_group_id is null and ra.starts_on <= current_date and (ra.ends_on is null or ra.ends_on >= current_date)`;
  ok("someone holds Club admin", adm.n > 0, `got ${adm.n}`);
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  await sql.end();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
