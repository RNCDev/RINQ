"use server";
import { redirect, RedirectType } from "next/navigation";
import { createClosure, endClosure, logReading, reportProblem, saveLayout, setLocker, updateWorkOrder, type LayoutChange } from "@/lib/facility-data";
import { requirePerson } from "@/lib/session";

const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? String(f.get(k)) : "");
const back = (room: string, q: string) => redirect(`/facility?${new URLSearchParams({ ...(room ? { room } : {}), ...Object.fromEntries(new URLSearchParams(q)) })}`, RedirectType.replace);

const offsetMin = (d: Date, tz: string) => {
  const s = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(s);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
};
/** "2026-12-19T09:00" (the form's datetime-local) read as wall time in the club's zone → Date. Right across a DST change. */
function local(v: string, tz: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const naive = new Date(`${v}:00Z`);
  if (isNaN(naive.getTime())) return null;
  try {
    let d = new Date(naive.getTime() - offsetMin(naive, tz) * 60000);
    d = new Date(naive.getTime() - offsetMin(d, tz) * 60000);
    return d;
  } catch { return null; }
}

export async function reportAction(f: FormData) {
  const me = await requirePerson();
  const r = await reportProblem(me.id, { spaceId: str(f, "space"), title: str(f, "title"), description: str(f, "description") });
  const from = str(f, "from");
  if (from === "report") redirect(typeof r === "object" ? `/facility/report?made=${r.number}` : "/facility/report?error=1", RedirectType.replace);
  back(str(f, "space"), typeof r === "object" ? `reported=${r.number}` : "error=report");
}

export async function closeAction(f: FormData) {
  const me = await requirePerson();
  const starts = local(str(f, "starts"), str(f, "tz")), open = str(f, "open") === "1";
  const ends = open ? null : local(str(f, "ends"), str(f, "tz"));
  const wo = str(f, "workOrder");
  const r = !starts || (!open && !ends) ? "invalid" : await createClosure(me.id, { spaceId: str(f, "space"), startsAt: starts, endsAt: ends, reason: str(f, "reason"),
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
  const r = await setLocker(me.id, str(f, "session"), str(f, "locker"), str(f, "label"));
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
    ...(f.has("company") ? { assigneeCompany: assignee || null, assigneePersonId: null } : {}),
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
