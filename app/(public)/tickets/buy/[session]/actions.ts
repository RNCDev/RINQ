"use server";
import { redirect, RedirectType } from "next/navigation";
import { buy } from "@/lib/tickets";
import { currentPerson } from "@/lib/session";

export type BuyState = { error: string | null; n: number; values: { adults: string; under4: string; rentals: string; members: string[]; name: string; email: string } | null };

const BUY_ERRORS: Record<string, string> = {
  invalid: "Check the numbers, name and email.",
  soldout: "Not enough tickets left for that many.",
  closed: "Sales for this session have closed.",
  notfound: "That session isn't selling tickets.",
};

const num = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? 0 : /^\d{1,3}$/.test(s) ? Number(s) : -1;
};

export async function buyAction(prev: BuyState, f: FormData): Promise<BuyState> {
  const me = await currentPerson();
  const str = (k: string) => (typeof f.get(k) === "string" ? String(f.get(k)) : "");
  const members = f.getAll("member").filter((m): m is string => typeof m === "string");
  const values = { adults: str("adults"), under4: str("under4"), rentals: str("rentals"), members, name: str("name"), email: str("email") };
  const r = await buy({
    sessionId: str("sessionId"),
    counts: { adults: num(f.get("adults")), under4: num(f.get("under4")), rentals: num(f.get("rentals")), members },
    buyerName: values.name, buyerEmail: values.email, viewerId: me?.id ?? null,
  });
  if (r.code === "ok" && r.ticket) redirect(`/tickets/${r.ticket}`, RedirectType.push);
  return { error: Object.hasOwn(BUY_ERRORS, r.code) ? BUY_ERRORS[r.code] : BUY_ERRORS.invalid, n: prev.n + 1, values };
}
