"use server";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { person } from "@/db/schema";
import { demoReloadAllowed, loadDemo } from "@/lib/demo-data";
import { devLoginEnabled, SESSION_COOKIE } from "@/lib/session";

export async function logInAs(formData: FormData) {
  if (!devLoginEnabled()) throw new Error("Dev login is turned off.");
  const id = String(formData.get("personId") ?? "");
  const [p] = /^[0-9a-f-]{36}$/i.test(id) ? await db.select({ id: person.id }).from(person).where(eq(person.id, id)).limit(1) : [];
  if (!p) redirect("/login?error=unknown");
  (await cookies()).set(SESSION_COOKIE, p.id, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
  redirect("/home");
}

/** Puts the demo data back as loaded (registrations, payments), so the next board member starts fresh. */
export async function resetDemo() {
  if (!devLoginEnabled() || !(await demoReloadAllowed())) redirect("/login?error=reset");
  await loadDemo();
  redirect("/login?reset=1");
}

export async function logOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
