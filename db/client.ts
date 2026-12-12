import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://localhost:5432/rinq_dev";

// One pool per process, kept across Next.js hot reloads in dev.
const g = globalThis as unknown as { __rinqSql?: ReturnType<typeof postgres> };
export const sqlClient = (g.__rinqSql ??= postgres(DATABASE_URL, { max: 5, onnotice: () => {} }));
export const db = drizzle(sqlClient, { schema, casing: "snake_case" });
export { schema };

/** Refuse destructive scripts against anything but a local dev database. */
export async function assertDevDatabase() {
  const [{ name }] = await sqlClient`select current_database() as name`;
  const allowed = (process.env.RINQ_DESTRUCTIVE_OK_DB ?? "rinq_dev").split(",");
  if (!allowed.includes(name)) {
    throw new Error(`Refusing to reset database "${name}". Only ${allowed.join(", ")} may be reset.`);
  }
  return name as string;
}
