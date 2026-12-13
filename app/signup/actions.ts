"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, sqlClient as sql } from "@/db/client";
import * as s from "@/db/schema";
import { devLoginEnabled, SESSION_COOKIE } from "@/lib/session";

export type Kid = { first: string; last: string; dob: string };
export type SignupState = { error?: string; values?: Record<string, string>; kids?: Kid[] };

const NAME = /^[\p{L}][\p{L}' .-]{0,59}$/u;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const PHONE = /^[+()\d\s.-]{7,20}$/;

/** Whole years between a YYYY-MM-DD date and today; null if not a real past date. */
function ageOf(ymd: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const d = new Date(`${ymd}T00:00:00Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== ymd) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age--;
  return age >= 0 && d < now ? age : null;
}

/**
 * Dev-only account sign-up: creates the person, their contact points, a household
 * and house account, and any kids with guardianship. Then logs them in.
 * Better Auth replaces the log-in half; the records stay the same.
 */
export async function signUp(_prev: SignupState, formData: FormData): Promise<SignupState> {
  if (!devLoginEnabled()) return { error: "Sign-up isn't open yet." };
  const v = (k: string) => String(formData.get(k) ?? "").trim();
  const values = { first: v("first"), last: v("last"), email: v("email").toLowerCase(), phone: v("phone"), dob: v("dob"), who: v("who") === "family" ? "family" : "me" };
  const all = (k: string) => formData.getAll(k).map((x) => String(x).trim());
  const firsts = all("kidFirst"), lasts = all("kidLast"), dobs = all("kidDob");
  const kids: Kid[] = values.who === "family"
    ? firsts.map((f, i) => ({ first: f, last: lasts[i] ?? "", dob: dobs[i] ?? "" })).filter((k) => k.first || k.last || k.dob)
    : [];
  const fail = (error: string): SignupState => ({ error, values, kids });

  if (!NAME.test(values.first) || !NAME.test(values.last)) return fail("Enter your first and last name.");
  if (!EMAIL.test(values.email) || values.email.length > 254) return fail("Enter an email address like name@example.com.");
  if (values.phone && !PHONE.test(values.phone)) return fail("Check the phone number, or leave it blank.");
  if (values.dob) {
    const age = ageOf(values.dob);
    if (age === null || age > 110) return fail("Check your date of birth, or leave it blank.");
    if (age < 18) return fail("Account holders are adults. Ask a parent or guardian to create the account and add you.");
  }
  if (values.who === "family" && kids.length === 0) return fail("Add at least one child, or choose “Just me”.");
  for (const [i, k] of kids.entries()) {
    const n = `Child ${i + 1}`;
    if (!NAME.test(k.first) || !NAME.test(k.last || values.last)) return fail(`${n}: enter a first and last name.`);
    const age = ageOf(k.dob);
    if (age === null) return fail(`${n}: enter a date of birth.`);
    if (age >= 18) return fail(`${n} is 18 or over and can create their own account.`);
    if (age < 3) return fail(`${n}: programs start at age 3. Check the date of birth.`);
  }
  if (kids.length > 8) return fail("Add up to 8 children here; the front desk can add more.");

  const [taken] = await sql<{ n: number }[]>`select count(*)::int as n from contact_point where kind = 'email' and lower(value) = ${values.email}`;
  if (taken.n > 0) return fail("That email is already on file at the club. Log in instead, or ask the front desk to link your account.");
  const [org] = await sql<{ id: string }[]>`select id from organization order by created_at limit 1`;
  if (!org) return fail("The club isn't set up in this database yet.");
  const o = { organizationId: org.id };

  const personId = await db.transaction(async (tx) => {
    const [me] = await tx.insert(s.person).values({ ...o, firstName: values.first, lastName: values.last, dateOfBirth: values.dob || null, lifecycleStage: "lead" }).returning({ id: s.person.id });
    await tx.insert(s.contactPoint).values([
      { ...o, personId: me.id, kind: "email" as const, value: values.email, isPrimary: true },
      ...(values.phone ? [{ ...o, personId: me.id, kind: "phone" as const, value: values.phone, isPrimary: true }] : []),
    ]);
    const [hh] = await tx.insert(s.household).values({ ...o, name: `${values.last} household`, primaryPersonId: me.id }).returning({ id: s.household.id });
    await tx.insert(s.householdMember).values({ ...o, householdId: hh.id, personId: me.id, relationship: "adult", canCharge: true });
    await tx.insert(s.billingAccount).values({ ...o, householdId: hh.id, name: `${values.last} house account` });
    for (const k of kids) {
      const [kid] = await tx.insert(s.person).values({ ...o, firstName: k.first, lastName: k.last || values.last, dateOfBirth: k.dob, lifecycleStage: "lead" }).returning({ id: s.person.id });
      await tx.insert(s.householdMember).values({ ...o, householdId: hh.id, personId: kid.id, relationship: "dependent" });
      await tx.insert(s.guardianship).values({ ...o, guardianPersonId: me.id, minorPersonId: kid.id });
    }
    return me.id;
  });

  (await cookies()).set(SESSION_COOKIE, personId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
  redirect("/home?welcome=1");
}
