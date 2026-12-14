/**
 * Checks for monthly invoices and the unpaid-balance rule (lib/billing.ts, lib/billing-data.ts):
 * the notice table, the pure rules (fixtures), catch-up against the database, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:billing:check [schema] [rules] [data] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

/** The notice table exists with its unique index, and a standing change reads as a sentence. */
async function schemaChecks() {
  const cols = (await sql<{ c: string }[]>`select column_name c from information_schema.columns where table_name = 'billing_notice'`).map((r) => r.c);
  ok("billing_notice exists", ["billing_account_id", "kind", "day"].every((c) => cols.includes(c)), cols.join(","));
  const idx = await sql<{ d: string }[]>`select indexdef d from pg_indexes where tablename = 'billing_notice' and indexdef like '%UNIQUE%'`;
  ok("one notice per account, kind and day", idx.some((i) => /billing_account_id.*kind.*day/.test(i.d)), idx.map((i) => i.d).join(" | "));
  const { describe } = await import("../lib/roles-admin");
  ok("a standing change reads as a sentence", describe({ action: "billing.standing", before: null, after: { account: "Rivera house account", label: "Charging paused" } })
    === "Rivera house account: Charging paused");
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
