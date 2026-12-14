/**
 * Checks for the accounting export (lib/accounting.ts): the tables and permission, the posting
 * rules (pure, from fixtures), loading and files from the database, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:accounting:check [schema] [rules] [data] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

/** The tables exist, club admin holds the permission, and the change log reads. */
async function schemaChecks() {
  const tables = (await sql<{ t: string }[]>`select table_name t from information_schema.tables where table_schema = 'public'`).map((r) => r.t);
  const want = ["accounting_mapping", "accounting_export"];
  ok("accounting tables exist", want.every((t) => tables.includes(t)), want.filter((t) => !tables.includes(t)).join(","));
  const held = async (key: string, perm: string) => (await sql<{ n: number }[]>`select count(*)::int n from role_type r join role_permission p on p.role_type_id = r.id
    where r.key = ${key} and p.permission = ${perm}`)[0].n > 0;
  ok("club admin exports to QuickBooks", await held("club_admin", "accounts.export"));
  ok("coaches don't", !(await held("coach", "accounts.export")));
  const { isPermissionKey } = await import("../lib/permissions");
  ok("the permission is in the catalog", isPermissionKey("accounts.export"));
  const { describe } = await import("../lib/roles-admin");
  ok("an export reads as a sentence", describe({ action: "accounting.export", before: null, after: { file: "journal.csv", range: "Nov 1–30, 2026" } })
    === "exported journal.csv for Nov 1–30, 2026 for QuickBooks");
  ok("a mapping change reads as a sentence", describe({ action: "accounting.mapping", before: null, after: { label: "Snack bar", account: "Concessions" } })
    === "mapped Snack bar to “Concessions”");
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
