"use server";
import { redirect, RedirectType } from "next/navigation";
import { clubZone, createClosure, previewClosure, endClosure, logReading, reportProblem, saveLayout, setLocker, updateWorkOrder, type LayoutChange } from "@/lib/facility-data";
import { wallTime } from "@/lib/facility";
import { requirePerson } from "@/lib/session";

const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? String(f.get(k)) : "");
// Back to the room in the Rooms tab, where these forms live.
const back = (room: string, q: string) => redirect(`/facility?${new URLSearchParams({ ...(room ? { view: "rooms", room } : {}), ...Object.fromEntries(new URLSearchParams(q)) })}`, RedirectType.replace);

export async function reportAction(f: FormData) {
  const me = await requirePerson();
  const r = await reportProblem(me.id, { spaceId: str(f, "space"), title: str(f, "title"), description: str(f, "description") });
  const from = str(f, "from");
  if (from === "report") redirect(typeof r === "object" ? `/facility/report?made=${r.number}` : "/facility/report?error=1", RedirectType.replace);
  back(str(f, "space"), typeof r === "object" ? `reported=${r.number}` : "error=report");
}

/** The close form's window, read as wall times in the club's zone (looked up here rather than trusted from the form). */
async function closeWindow(viewerId: string, f: FormData) {
  const tz = (await clubZone(viewerId)) ?? "America/New_York";
  const starts = wallTime(str(f, "starts"), tz) ?? null, open = str(f, "open") === "1";
  const ends = open ? null : wallTime(str(f, "ends"), tz) ?? null;
  return { starts, open, ends };
}

export type ClosePreview = { space: string; sessions: { title: string; when: string }[]; tickets: number } | { error: string };

/** What "Close it" would cancel and refund, shown before anyone confirms. Changes nothing. */
export async function previewCloseAction(f: FormData): Promise<ClosePreview> {
  const me = await requirePerson();
  const { starts, open, ends } = await closeWindow(me.id, f);
  if (!starts || (!open && !ends)) return { error: "Pick when the closure starts and ends, or tick Until further notice." };
  const r = await previewClosure(me.id, { spaceId: str(f, "part") || str(f, "space"), startsAt: starts, endsAt: ends });
  if (r === "invalid") return { error: "The end has to be after the start." };
  if (r === "notfound") return { error: "This room can't be closed from here." };
  return r;
}

export async function closeAction(f: FormData) {
  const me = await requirePerson();
  const { starts, open, ends } = await closeWindow(me.id, f);
  const wo = str(f, "workOrder");
  const r = !starts || (!open && !ends) ? "invalid" : await createClosure(me.id, { spaceId: str(f, "part") || str(f, "space"), startsAt: starts, endsAt: ends, reason: str(f, "reason"),
    ...(wo ? { workOrderNumber: Number(wo) } : {}) });
  const to = str(f, "return");
  const q = typeof r === "object" ? `closed=${r.cancelled}.${r.refunded}.${r.messaged}` : "error=closure";
  if (to.startsWith("/facility/work-orders/")) redirect(`${to}?${q}`, RedirectType.replace);
  back(str(f, "space"), q);
}

export async function endClosureAction(f: FormData) {
  const me = await requirePerson();
  const r = await endClosure(me.id, str(f, "closure"));
  back(str(f, "space"), r === "ok" ? "reopened=1" : "error=reopen");
}

export async function readingAction(f: FormData) {
  const me = await requirePerson();
  const v = str(f, "value").trim();
  const r = v === "" ? "invalid" : await logReading(me.id, str(f, "equipment"), str(f, "key"), Number(v));
  back(str(f, "space"), r === "ok" ? "logged=1" : "error=reading");
}

export async function lockerAction(f: FormData) {
  const me = await requirePerson();
  const from = str(f, "from");
  const r = await setLocker(me.id, str(f, "session"), str(f, "locker"), str(f, "label"), from || undefined);
  back(str(f, "space"), r === "ok" ? "locker=1" : `error=locker-${r}`);
}

export async function workOrderAction(f: FormData) {
  const me = await requirePerson();
  const n = Number(str(f, "number"));
  const cost = str(f, "cost").trim();
  const assignee = str(f, "company").trim();
  const r = await updateWorkOrder(me.id, n, {
    ...(str(f, "status") ? { status: str(f, "status") } : {}),
    ...(str(f, "priority") ? { priority: str(f, "priority") } : {}),
    ...(f.has("company") ? { assigneeCompany: assignee || null } : {}),
    ...(f.has("cost") ? { costCents: cost === "" ? null : Math.round(Number(cost) * 100) } : {}),
    note: str(f, "note"),
  });
  redirect(`/facility/work-orders/${n}?${r === "ok" ? "saved=1" : "error=1"}`, RedirectType.replace);
}

/** Called from the floor plan's Edit layout. */
export async function saveLayoutAction(rooms: LayoutChange[]): Promise<"ok" | "notfound" | "invalid"> {
  const me = await requirePerson();
  return saveLayout(me.id, rooms);
}
