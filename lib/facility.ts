/**
 * Facility rules, pure: which sessions a closure cancels, a room's state, locker room
 * assignment, reading ranges, maintenance due, and the words members read.
 * lib/facility-data.ts applies them to the database.
 */
import { money } from "./billing";

export type Space = { id: string; parentId: string | null; name: string; type: string; womens?: boolean };
export type Sess = { id: string; spaceId: string; startsAt: Date; endsAt: Date; status: string; groups: string[] };
export type RoomState = "closed" | "work" | "busy" | "ok";

/** The space and its children (closing the rink closes both halves). */
export function closedSpaces(spaces: Space[], spaceId: string): Set<string> {
  const out = new Set([spaceId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const s of spaces) if (s.parentId && out.has(s.parentId) && !out.has(s.id)) { out.add(s.id); grew = true; }
  }
  return out;
}

/**
 * Sessions a closure cancels: not cancelled, not over by `now`, overlapping the window (no end: forever),
 * on the closed space, its children, or its parent (a whole-sheet session can't run on a half-closed sheet).
 */
export function affected(spaces: Space[], sessions: Sess[], c: { spaceId: string; startsAt: Date; endsAt: Date | null }, now: Date): Sess[] {
  const hit = closedSpaces(spaces, c.spaceId);
  const parent = spaces.find((s) => s.id === c.spaceId)?.parentId;
  if (parent) hit.add(parent);
  return sessions.filter((s) => s.status !== "cancelled" && s.endsAt > now && hit.has(s.spaceId)
    && s.endsAt > c.startsAt && (c.endsAt === null || s.startsAt < c.endsAt));
}

/** partClosed: part of the room (a rink half) is closed now: it needs attention, but isn't out of service. */
export function roomState(i: { closedNow: boolean; openWorkOrders: number; flagged: boolean; inUse: boolean; partClosed?: boolean }): RoomState {
  if (i.closedNow) return "closed";
  if (i.openWorkOrders > 0 || i.flagged || i.partClosed) return "work";
  return i.inUse ? "busy" : "ok";
}

export const readingFlag = (value: number, r: { min: number; max: number }) => value < r.min || value > r.max;

export function maintenanceDue(p: { everyDays: number | null; everyHours: number | null; lastDoneAt: Date; lastDoneHours: number | null }, now: Date, hoursNow: number | null): boolean {
  if (p.everyDays !== null && now.getTime() - p.lastDoneAt.getTime() >= p.everyDays * 86400000) return true;
  return p.everyHours !== null && hoursNow !== null && hoursNow - (p.lastDoneHours ?? 0) >= p.everyHours;
}

const BEFORE = 30 * 60000, AFTER = 15 * 60000;
export type LockerSession = { id: string; startsAt: Date; endsAt: Date; groups: { id: string; name: string }[]; kind: string; title?: string };
export type NewLocker = { sessionId: string; spaceId: string; groupId: string | null; label: string; startsAt: Date; endsAt: Date };

/**
 * One locker room per owning group (contract ice: one, named for the session; public skate: none), from
 * 30 minutes before to 15 after. General rooms first by name, women's last; never double-booked.
 */
export function assignLockers(sessions: LockerSession[], rooms: Space[], taken: { spaceId: string; startsAt: Date; endsAt: Date }[]): NewLocker[] {
  const order = [...rooms].sort((a, b) => Number(!!a.womens) - Number(!!b.womens) || a.name.localeCompare(b.name, "en", { numeric: true }));
  const busy = [...taken];
  const out: NewLocker[] = [];
  for (const s of [...sessions].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id))) {
    if (s.kind === "public") continue;
    const startsAt = new Date(s.startsAt.getTime() - BEFORE), endsAt = new Date(s.endsAt.getTime() + AFTER);
    const who = s.groups.length ? s.groups.map((g) => ({ groupId: g.id as string | null, label: g.name })) : [{ groupId: null, label: s.title ?? "Contract ice" }];
    for (const w of who) {
      const room = order.find((r) => !busy.some((b) => b.spaceId === r.id && b.startsAt < endsAt && b.endsAt > startsAt));
      if (!room) break;
      busy.push({ spaceId: room.id, startsAt, endsAt });
      out.push({ sessionId: s.id, spaceId: room.id, ...w, startsAt, endsAt });
    }
  }
  return out;
}

// Words.
const parts = (d: Date, tz: string) => {
  const f = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
    .formatToParts(d).map((p) => [p.type, p.value]));
  const h = Number(f.hour), m = f.minute;
  return { day: `${f.weekday} ${f.month} ${f.day}`, md: `${f.month} ${f.day}`, month: f.month, date: f.day, clock: m === "00" ? `${h}` : `${h}:${m}`, ampm: f.dayPeriod.toLowerCase(), midnight: h === 12 && m === "00" && f.dayPeriod === "AM" };
};

/** "Sat Dec 19, 3:30–4:45 pm" or "Sat Dec 19, 11 am–1 pm". */
export function sessionWhen(a: Date, b: Date, tz: string): string {
  const x = parts(a, tz), y = parts(b, tz);
  return x.ampm === y.ampm ? `${x.day}, ${x.clock}–${y.clock} ${y.ampm}` : `${x.day}, ${x.clock} ${x.ampm}–${y.clock} ${y.ampm}`;
}

/** "Sat Dec 19, 9 am–5 pm", "Dec 19–21" (whole days), or "from Sat Dec 19, 9:30 am, until further notice". */
export function closureWhen(startsAt: Date, endsAt: Date | null, tz: string): string {
  const a = parts(startsAt, tz);
  if (!endsAt) return `from ${a.day}, ${a.clock} ${a.ampm}, until further notice`;
  const b = parts(endsAt, tz);
  if (a.day === b.day) return sessionWhen(startsAt, endsAt, tz);
  if (a.midnight && b.midnight) {
    const last = parts(new Date(endsAt.getTime() - 3600000), tz);
    return a.month === last.month ? `${a.md}–${last.date}` : `${a.md}–${last.md}`;
  }
  return `${a.day}, ${a.clock} ${a.ampm} to ${b.day}, ${b.clock} ${b.ampm}`;
}

export function closureMessage(o: { space: string; when: string; reason: string; sessions: { title: string; when: string; refundCents: number | null }[] }): string {
  const items = o.sessions.map((s) => `${s.title}, ${s.when}${s.refundCents ? ` (your ${money(s.refundCents)} ticket is refunded)` : ""}`);
  return `${o.space} is closed ${o.when}: ${o.reason}. Cancelled for you: ${items.join("; ")}.`;
}

export function lockerMoveMessage(o: { session: string; from: string; to: string | null }): string {
  return o.to ? `${o.session}: your locker room is now ${o.to} (${o.from} is closed).` : `${o.session}: there's no locker room for this one (${o.from} is closed).`;
}

const offsetMinutes = (d: Date, tz: string) => {
  const s = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(s);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
};
/** "2026-12-19T09:00" (a datetime-local value) read as wall time in the club's zone → the instant. Right across a DST change. */
export function wallTime(v: string, tz: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return undefined;
  const naive = new Date(`${v}:00Z`);
  if (isNaN(naive.getTime())) return undefined;
  try {
    const first = new Date(naive.getTime() - offsetMinutes(naive, tz) * 60000);
    return new Date(naive.getTime() - offsetMinutes(first, tz) * 60000);
  } catch { return undefined; }
}
