"use server";
import { redirect, RedirectType } from "next/navigation";
import { answer, type Answer } from "@/lib/rsvp";
import { requirePerson } from "@/lib/session";

/** Only back to the calendar or Home. */
const safeBack = (x: string) => (/^\/(schedule|home)(\?[\w=&%.-]*)?$/.test(x) ? x : "/schedule");

export async function answerAction(f: FormData) {
  const me = await requirePerson();
  const r = await answer(me.id, String(f.get("sessionId") ?? ""), String(f.get("personId") ?? ""), String(f.get("answer") ?? "") as Answer, String(f.get("note") ?? ""));
  const back = safeBack(String(f.get("back") ?? ""));
  const url = new URL(back, "http://x");
  url.searchParams.set("rsvp", r);
  redirect(`${url.pathname}${url.search}#coming`, RedirectType.replace);
}
