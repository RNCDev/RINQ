/**
 * pnpm db:demo: load the demo catalog and house-account history (lib/demo-data.ts).
 *   RINQ_DEMO_DB_OK=<dbname> pnpm db:demo    # a database other than rinq_dev, on purpose
 */
import { sqlClient as sql } from "./client";
import { loadDemo } from "../lib/demo-data";

loadDemo()
  .then(async (c) => { console.log(`Demo data: ${c.offerings} offerings, ${c.registrations} registrations, ${c.charges} charges, ${c.personas} persona accounts.`); await sql.end(); })
  .catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
