"use server";
import { redirect, RedirectType } from "next/navigation";
import { nudge, takeAttendance, type Mark } from "@/lib/rsvp";
import { requirePerson } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const teamQ = (f: FormData) => (/^[0-9a-f-]{36}$/i.test(str(f, "team")) ? `team=${str(f, "team")}&` : "");

/** Posts the "haven't answered yet" message in the team chat. */
export async function nudgeAction(f: FormData) {
  const me = await requirePerson();
  const r = await nudge(me.id, str(f, "sessionId"));
  redirect(`/teams?${teamQ(f)}nudged=${r}#coming`, RedirectType.replace);
}

/** Saves the attendance sheet: one mark per player, from radio fields named mark_<personId>. */
export async function attendanceAction(f: FormData) {
  const me = await requirePerson();
  const id = str(f, "sessionId");
  const marks: Record<string, Mark> = {};
  for (const [k, v] of f.entries()) if (k.startsWith("mark_")) marks[k.slice(5)] = String(v) as Mark;
  const r = await takeAttendance(me.id, id, marks);
  if (r === "ok") redirect(`/teams?${teamQ(f)}taken=1#coming`, RedirectType.replace);
  redirect(`/teams/attendance/${encodeURIComponent(id)}?${teamQ(f)}error=${r}`, RedirectType.replace);
}
