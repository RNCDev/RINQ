"use server";
import { redirect, RedirectType } from "next/navigation";
import { requirePerson } from "@/lib/session";
import { checkIn, doorSale, memberCheckIn, voidOrder } from "@/lib/tickets";

const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? String(f.get(k)) : "");
const num = (f: FormData, k: string) => {
  const s = str(f, k).trim();
  return s === "" ? 0 : /^\d{1,3}$/.test(s) ? Number(s) : -1;
};
const back = (session: string, r: string, t?: string, tab?: string) => {
  const p = new URLSearchParams({ s: session, r });
  if (t) p.set("t", t);
  redirect(`/desk?${p}${tab ? `#tab-${tab}` : ""}`, RedirectType.replace);
};

export async function checkInAction(f: FormData) {
  const me = await requirePerson();
  const s = str(f, "session");
  const r = await checkIn(me.id, s, str(f, "code"));
  back(s, r ? r.result : "notallowed", r?.ticket?.code);
}

export async function walkInAction(f: FormData) {
  const me = await requirePerson();
  const s = str(f, "session");
  const r = await doorSale(me.id, s, { adults: num(f, "adults"), under4: num(f, "under4"), rentals: num(f, "rentals"), members: [] }, str(f, "name"));
  back(s, r.code === "ok" ? "sold" : r.code, r.ticket, "walkin");
}

export async function memberAction(f: FormData) {
  const me = await requirePerson();
  const s = str(f, "session");
  const r = await memberCheckIn(me.id, s, str(f, "person"));
  back(s, r.code === "ok" ? "member" : r.code === "invalid" ? "notmember" : r.code, r.ticket);
}

export async function voidAction(f: FormData) {
  const me = await requirePerson();
  const s = str(f, "session");
  const r = await voidOrder(me.id, str(f, "code"));
  back(s, r === "ok" ? "voided" : "cantvoid", str(f, "code"), "tickets");
}
