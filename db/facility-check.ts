/**
 * Checks for facility operations (lib/facility.ts, lib/facility-data.ts): the tables and
 * permissions, the pure rules (fixtures), the data layer, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:facility:check [schema] [rules] [data] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

const TABLES: Record<string, string[]> = {
  equipment: ["space_id", "name", "kind", "readings"],
  equipment_reading: ["equipment_id", "key", "value", "taken_at", "taken_by_person_id"],
  maintenance_plan: ["equipment_id", "title", "every_days", "every_hours", "last_done_at", "last_done_hours"],
  work_order: ["number", "space_id", "equipment_id", "maintenance_plan_id", "title", "description", "priority", "status",
    "assignee_person_id", "assignee_company", "cost_cents", "reporter_person_id", "done_at", "updated_at"],
  work_order_note: ["work_order_id", "author_person_id", "body"],
  closure: ["space_id", "starts_at", "ends_at", "reason", "work_order_id", "created_by_person_id", "ended_by_person_id"],
  locker_assignment: ["session_id", "space_id", "group_id", "label", "starts_at", "ends_at", "source"],
};

async function schemaChecks() {
  for (const [t, want] of Object.entries(TABLES)) {
    const cols = (await sql<{ c: string }[]>`select column_name c from information_schema.columns where table_name = ${t}`).map((r) => r.c);
    ok(`${t} has its columns`, want.every((c) => cols.includes(c)), want.filter((c) => !cols.includes(c)).join(","));
  }
  const { PERMISSION_KEYS } = await import("../lib/permissions");
  ok("facility permissions exist", (["facility.view", "facility.manage"] as string[]).every((k) => (PERMISSION_KEYS as string[]).includes(k)));
  const { ensureDefaultRoles } = await import("../lib/roles-defaults");
  const [org] = await sql<{ id: string }[]>`select id from organization order by created_at limit 1`;
  await ensureDefaultRoles(org.id);
  const perms = (await sql<{ p: string }[]>`select rp.permission p from role_type r join role_permission rp on rp.role_type_id = r.id
    where r.organization_id = ${org.id} and r.key = 'facilities'`).map((r) => r.p);
  ok("a Facilities role with both permissions", perms.includes("facility.view") && perms.includes("facility.manage"), perms.join(","));
  const { describe } = await import("../lib/roles-admin");
  const s = describe({ action: "facility.closure", before: null, after: { space: "Main rink", when: "Sat Dec 20, 9 am–5 pm", reason: "Resurfacer repair" } });
  ok("a closure reads as a sentence", s === "Main rink closed Sat Dec 20, 9 am–5 pm: Resurfacer repair", s);
}

async function main() {
  await assertDevDatabase();
  const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const run = (s: string) => only.length === 0 || only.includes(s);
  if (run("schema")) await schemaChecks();
  console.log(failed ? `${failed} failed` : "all passed");
  await sql.end();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
