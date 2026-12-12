/**
 * Dev-only "log in as": a cookie holding a person id. No passwords, no auth library yet.
 * Better Auth replaces this; until then it is switched off in production unless
 * RINQ_DEV_LOGIN=1 is set on purpose.
 */
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { person } from "@/db/schema";

export const SESSION_COOKIE = "rinq_dev_person";

export const devLoginEnabled = () =>
  process.env.NODE_ENV !== "production" || process.env.RINQ_DEV_LOGIN === "1";

export async function currentPerson() {
  if (!devLoginEnabled()) return null;
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [p] = await db.select().from(person).where(eq(person.id, id)).limit(1);
  return p ?? null;
}

/** For pages that need someone signed in. */
export async function requirePerson() {
  const p = await currentPerson();
  if (!p) redirect("/login");
  return p;
}
