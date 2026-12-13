/** Writes each persona's tabs and managed teams to the file named by RINQ_TABS_SNAPSHOT (for db/rbac-check.ts "tabs"). */
import { writeFileSync } from "node:fs";
import { sqlClient as sql } from "./client";
import { listPersonas } from "../lib/personas";
import { tabsFor } from "../lib/nav";
import { managedTeams } from "../lib/queries";
import { mySessions } from "../lib/schedule";

const { personas } = await listPersonas();
const out: Record<string, { tabs: string[]; teams: string[]; manage: string[] }> = {};
const [{ org, from }] = await sql<{ org: string; from: string }[]>`select id as org, to_char(current_date - 7, 'YYYY-MM-DD') as "from" from organization order by created_at limit 1`;
for (const p of personas) {
  if (!p.personId) continue;
  out[p.personId] = { tabs: (await tabsFor(p.personId)).filter((t) => t !== "messages"), teams: (await managedTeams(p.personId)).map((t) => t.teamId).sort(),
    manage: (await mySessions(p.personId, org, from, 35)).filter((x) => x.why.includes("manage")).map((x) => x.id).sort() };
}
writeFileSync(process.env.RINQ_TABS_SNAPSHOT!, JSON.stringify(out, null, 1));
console.log(`snapshot of ${Object.keys(out).length} personas`);
await sql.end();
