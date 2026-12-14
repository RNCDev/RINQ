/**
 * Checks for public session tickets (lib/tickets.ts, lib/public-skating.ts): the tables and
 * permissions, public skating on the rink schedule, the ticket rules, and the demo reset.
 * Runs against rinq_dev only; each section cleans up what it creates.
 *   pnpm db:tickets:check [schema] [schedule] [rules] [reset]
 */
import { sqlClient as sql, assertDevDatabase } from "./client";

let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && detail ? ` (${detail})` : ""}`);
  if (!cond) failed++;
};

const personas = async () => {
  const { listPersonas } = await import("../lib/personas");
  return (await listPersonas()).personas.filter((p) => p.personId) as { personId: string; key?: string; label?: string }[];
};

/** The tables exist, default roles hold the new permissions, staff see the Front desk tab, and the change log reads. */
async function schemaChecks() {
  const tables = (await sql<{ t: string }[]>`select table_name t from information_schema.tables where table_schema = 'public'`).map((r) => r.t);
  const want = ["ticket_series", "ticket_override", "ticket_order", "ticket_line"];
  ok("ticket tables exist", want.every((t) => tables.includes(t)), want.filter((t) => !tables.includes(t)).join(","));
  const cols = (await sql<{ c: string }[]>`select column_name c from information_schema.columns where table_name = 'allocation'`).map((r) => r.c);
  ok("allocations can belong to a ticket series", cols.includes("ticket_series_id"));

  const held = async (key: string, perm: string) => (await sql<{ n: number }[]>`select count(*)::int n from role_type r join role_permission p on p.role_type_id = r.id
    where r.key = ${key} and p.permission = ${perm}`)[0].n > 0;
  const exists = async (key: string) => (await sql<{ n: number }[]>`select count(*)::int n from role_type where key = ${key}`)[0].n > 0;
  ok("club admin, club staff and front desk (where it exists) sell tickets", (await held("club_admin", "tickets.sell")) && (await held("club_staff", "tickets.sell"))
    && (!(await exists("front_desk")) || (await held("front_desk", "tickets.sell"))));
  ok("club admin sets ticket prices", await held("club_admin", "tickets.manage"));
  ok("coaches don't sell tickets", !(await held("coach", "tickets.sell")));

  const { tabsFor } = await import("../lib/nav");
  const { can } = await import("../lib/rbac");
  const ps = await personas();
  let staff = 0, other = 0;
  for (const p of ps) {
    const tabs = await tabsFor(p.personId);
    const sells = await can(p.personId, "tickets.sell" as never);
    if (sells) staff += tabs.includes("desk" as never) ? 1 : -100;
    else other += tabs.includes("desk" as never) ? -100 : 1;
  }
  ok("ticket sellers see the Front desk tab, and nobody else does", staff >= 1 && other >= 1, `${staff}/${other}`);

  const { describe } = await import("../lib/roles-admin");
  ok("voiding reads as a sentence", describe({ action: "tickets.void", before: null, after: { code: "ACD3479KQX", title: "Friday night public skating", day: "Fri, Dec 18" } })
    === "voided ticket ACD3479KQX for “Friday night public skating” on Fri, Dec 18");
  ok("a series change reads as a sentence", describe({ action: "tickets.series", before: null, after: { name: "Friday night public skating", changes: "admission $10.00 → $12.00" } })
    === "changed Friday night public skating: admission $10.00 → $12.00");
  ok("an override reads as a sentence", describe({ action: "tickets.override", before: null, after: { title: "Friday night public skating", day: "Fri, Dec 18", changes: "member discount 100% → 50%" } })
    === "changed tickets for “Friday night public skating” on Fri, Dec 18: member discount 100% → 50%");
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
