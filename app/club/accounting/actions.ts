"use server";
import { redirect, RedirectType } from "next/navigation";
import { nowLocal } from "@/lib/cal";
import { parseRange, setMapping } from "@/lib/accounting-data";
import { requirePerson } from "@/lib/session";

const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? String(f.get(k)) : "");

export async function mappingAction(f: FormData) {
  const me = await requirePerson();
  const key = str(f, "key");
  const r = await setMapping(me.id, key, str(f, "account"));
  const { from, to } = parseRange(str(f, "from"), str(f, "to"), nowLocal().today);
  const result = r === "ok" ? `saved=${encodeURIComponent(key)}` : "error=1";
  redirect(`/club/accounting?from=${from}&to=${to}&${result}#mapping`, RedirectType.replace);
}
