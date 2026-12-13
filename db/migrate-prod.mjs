// Applies db/migrations at deploy time (Fly release_command). The production image has no
// dev tools, so this uses only drizzle-orm's migrator and postgres, copied in by the Dockerfile.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const here = dirname(fileURLToPath(import.meta.url));
const client = postgres(url, { max: 1, onnotice: () => {} });
await migrate(drizzle(client), { migrationsFolder: process.env.RINQ_MIGRATIONS ?? join(here, "migrations") });
await client.end();
console.log("migrations up to date");
