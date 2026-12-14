"use server";
import { redirect, RedirectType } from "next/navigation";
import { requirePerson } from "@/lib/session";
import { setOverride, setSeries } from "@/lib/tickets";

const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? String(f.get(k)).trim() : "");
/** "10", "10.5", "$10.50" → cents; "" → null; anything else → NaN (refused by the rules). */
const cents = (s: string) => {
  if (s === "") return null;
  const m = /^\$?(\d{1,4})(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : NaN;
};
const whole = (s: string) => (s === "" ? null : /^\d{1,4}$/.test(s) ? Number(s) : NaN);

export async function seriesAction(f: FormData) {
  const me = await requirePerson();
  const key = str(f, "key");
  const r = await setSeries(me.id, key, {
    admissionCents: cents(str(f, "admission")) ?? NaN, rentalCents: cents(str(f, "rental")) ?? NaN,
    memberDiscountPct: whole(str(f, "discount")) ?? NaN, capacity: whole(str(f, "capacity")) ?? NaN,
  });
  redirect(`/club/tickets?${r === "ok" ? "saved" : "error"}=${encodeURIComponent(key)}#${encodeURIComponent(key)}`, RedirectType.replace);
}

export async function overrideAction(f: FormData) {
  const me = await requirePerson();
  const key = str(f, "key");
  const clear = str(f, "clear") === "1";
  const r = await setOverride(me.id, str(f, "session"), clear ? null : {
    admissionCents: cents(str(f, "admission")), rentalCents: cents(str(f, "rental")),
    memberDiscountPct: whole(str(f, "discount")), capacity: whole(str(f, "capacity")),
  });
  redirect(`/club/tickets?${r === "ok" ? "saved" : "error"}=${encodeURIComponent(key)}#${encodeURIComponent(key)}`, RedirectType.replace);
}
