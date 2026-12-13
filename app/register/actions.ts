"use server";
import { redirect } from "next/navigation";
import { registerPerson } from "@/lib/commerce";
import { requirePerson } from "@/lib/session";

/** Register someone in my household for a program; the fee goes on the house account. */
export async function register(formData: FormData) {
  const me = await requirePerson();
  const offeringId = String(formData.get("offeringId") ?? "");
  const personId = String(formData.get("personId") ?? "");
  const result = await registerPerson(me.id, personId, offeringId);
  const q = new URLSearchParams(result === "ok" ? { done: offeringId, who: personId } : { error: result });
  redirect(`/register?${q}#top`);
}
