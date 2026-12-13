"use server";
import { redirect } from "next/navigation";
import { payBalanceFor } from "@/lib/commerce";
import { requirePerson } from "@/lib/session";

/** Demo: records a card payment for the whole balance. No card is charged. */
export async function payBalance() {
  const me = await requirePerson();
  const paid = await payBalanceFor(me.id);
  redirect(paid ? `/account?paid=${paid}` : "/account");
}
