/**
 * The people you can "log in as". Real people are listed in data/private/personas.json
 * (git-ignored, used with `pnpm db:import`). A deployed server gets the same JSON from the
 * RINQ_PERSONAS secret instead, so the file never goes into an image. Without either, the
 * demo-seed people in data/personas.example.json are used.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { person } from "@/db/schema";

type PersonaSpec = { firstName: string; lastName: string; label: string; blurb: string };

function loadSpecs(): { specs: PersonaSpec[]; source: "private" | "example" } {
  if (process.env.RINQ_PERSONAS) return { specs: JSON.parse(process.env.RINQ_PERSONAS), source: "private" };
  const priv = join(process.cwd(), "data/private/personas.json");
  if (existsSync(priv)) return { specs: JSON.parse(readFileSync(priv, "utf8")), source: "private" };
  return { specs: JSON.parse(readFileSync(join(process.cwd(), "data/personas.example.json"), "utf8")), source: "example" };
}

export async function listPersonas() {
  const { specs, source } = loadSpecs();
  const personas = await Promise.all(specs.map(async (spec) => {
    const [match] = await db.select({ id: person.id, firstName: person.firstName, lastName: person.lastName })
      .from(person)
      .where(and(
        eq(sql`lower(${person.firstName})`, spec.firstName.toLowerCase()),
        eq(sql`lower(${person.lastName})`, spec.lastName.toLowerCase()),
      ))
      .limit(1);
    return { ...spec, personId: match?.id ?? null };
  }));
  return { personas, source };
}
