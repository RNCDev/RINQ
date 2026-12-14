/**
 * RSVP and attendance for team sessions (practices and games), for the coach.
 *
 * - Team session: from a `program` allocation, not cancelled. Its groups are its eligible groups.
 * - Expected: the active roster of those groups.
 * - Answers (Going · Maybe · Can't go, plus a note): the person themselves or a guardian whose
 *   guardianship hasn't ended, until the start. A note is seen by answerers and coaches only.
 * - Coaches: team.manage held on one of the session's groups or a group above it (never club-wide).
 *   They see answers, nudge the no-replies in the team chat, and take attendance from 30 minutes
 *   before the start to 7 days after the end. A save marks every expected player and never changes
 *   the answer.
 * - Demo answers and marks carry their own flags, cleared by a real answer or a coach's save.
 */
import { sqlClient as sql } from "@/db/client";
import { groupsHeldOn } from "./rbac";
import { currentSeason } from "./forms";
import { conversationForGroup, postMessage } from "./messages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

export type Answer = "going" | "maybe" | "not_going";
export type Mark = "present" | "absent" | "excused";
export type Code = "ok" | "notfound" | "invalid" | "closed";
export const ANSWERS: Answer[] = ["going", "maybe", "not_going"];
export const MARKS: Mark[] = ["present", "absent", "excused"];
const isAnswer = (x: unknown): x is Answer => typeof x === "string" && (ANSWERS as string[]).includes(x);
const isMark = (x: unknown): x is Mark => typeof x === "string" && (MARKS as string[]).includes(x);
const NOTE_MAX = 140;
const NAME = sql`coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name`;

type Session = { id: string; org: string; title: string; day: string; startMin: number; space: string; startsAt: Date; endsAt: Date; past: boolean; open: boolean; groups: string[] };

/** Session fields in the club's time zone. `open` = inside the attendance window. */
const COLS = sql`s.id, s.organization_id as org, s.title, sp.name as space, s.starts_at as "startsAt", s.ends_at as "endsAt",
  to_char(s.starts_at at time zone o.timezone, 'YYYY-MM-DD') as day,
  (extract(hour from s.starts_at at time zone o.timezone) * 60 + extract(minute from s.starts_at at time zone o.timezone))::int as "startMin",
  s.starts_at <= now() as past,
  (now() between s.starts_at - interval '30 minutes' and s.ends_at + interval '7 days') as open,
  array(select e.group_id from session_eligible_group e where e.session_id = s.id) as groups`;
const TEAM = sql`a.kind = 'program' and s.status <> 'cancelled'`;

async function teamSession(sessionId: string): Promise<Session | null> {
  if (!isId(sessionId)) return null;
  const [s] = await sql<Session[]>`select ${COLS} from scheduled_session s join allocation a on a.id = s.allocation_id
    join space sp on sp.id = s.space_id join organization o on o.id = s.organization_id where s.id = ${sessionId} and ${TEAM}`;
  return s ?? null;
}

type Row = { id: string; name: string; answer: Answer | null; note: string | null; mark: Mark | null; rsvpDemo: boolean; attendanceDemo: boolean };

/** The active roster of the session's groups, with their answers and marks. */
async function expected(s: Session): Promise<Row[]> {
  return sql<Row[]>`
    select p.id, ${NAME} as name, sp.rsvp::text as answer, sp.rsvp_note as note, sp.attendance::text as mark,
      coalesce(sp.rsvp_demo, false) as "rsvpDemo", coalesce(sp.attendance_demo, false) as "attendanceDemo"
    from person p
    left join session_participant sp on sp.session_id = ${s.id} and sp.person_id = p.id and sp.role = 'participant'
    where p.id in (select gm.person_id from group_member gm where gm.group_id = any(${s.groups}::uuid[])
      and (gm.ends_on is null or gm.ends_on >= current_date))
    order by p.last_name, p.first_name`;
}

async function mayAnswer(viewerId: string, personId: string) {
  if (viewerId === personId) return true;
  const [g] = await sql<{ n: number }[]>`select count(*)::int n from guardianship
    where guardian_person_id = ${viewerId} and minor_person_id = ${personId} and ended_at is null`;
  return g.n > 0;
}

async function isCoach(viewerId: string, groups: string[]) {
  const held = await groupsHeldOn(viewerId, "team.manage");
  return groups.some((g) => held.includes(g));
}

// ---------- families ----------

export type FamilySession = { id: string; title: string; day: string; startMin: number; space: string; past: boolean;
  people: { id: string; name: string; answer: Answer | null; note: string | null; attendance: Mark | null; attendanceDemo: boolean }[] };

/** Team sessions for the viewer and the minors they're a guardian of: the next `days` days, and the last week's marked ones. */
export async function myAnswers(viewerId: string, days = 7): Promise<FamilySession[]> {
  if (!isId(viewerId)) return [];
  const people = await sql<{ id: string; name: string }[]>`
    select p.id, ${NAME} as name from person p where p.id = ${viewerId}
    union
    select p.id, ${NAME} from guardianship g join person p on p.id = g.minor_person_id where g.guardian_person_id = ${viewerId} and g.ended_at is null`;
  const ids = people.map((p) => p.id);
  const rows = await sql<(Omit<FamilySession, "people"> & { person: string; answer: Answer | null; note: string | null; attendance: Mark | null; attendanceDemo: boolean })[]>`
    select s.id, s.title, sp.name as space, s.starts_at <= now() as past,
      to_char(s.starts_at at time zone o.timezone, 'YYYY-MM-DD') as day,
      (extract(hour from s.starts_at at time zone o.timezone) * 60 + extract(minute from s.starts_at at time zone o.timezone))::int as "startMin",
      gm.person_id as person, x.rsvp::text as answer, x.rsvp_note as note, x.attendance::text as attendance, coalesce(x.attendance_demo, false) as "attendanceDemo"
    from scheduled_session s join allocation a on a.id = s.allocation_id join space sp on sp.id = s.space_id join organization o on o.id = s.organization_id
    join session_eligible_group e on e.session_id = s.id
    join group_member gm on gm.group_id = e.group_id and gm.person_id = any(${ids}::uuid[]) and (gm.ends_on is null or gm.ends_on >= current_date)
    left join session_participant x on x.session_id = s.id and x.person_id = gm.person_id and x.role = 'participant'
    where ${TEAM} and (
      (s.starts_at > now() and s.starts_at < now() + make_interval(days => ${days}))
      or (s.starts_at <= now() and s.starts_at > now() - interval '7 days' and x.attendance is not null))
    order by s.starts_at, gm.person_id`;
  const name = new Map(people.map((p) => [p.id, p.name]));
  const out: FamilySession[] = [];
  for (const r of rows) {
    let s = out.find((x) => x.id === r.id);
    if (!s) out.push((s = { id: r.id, title: r.title, day: r.day, startMin: r.startMin, space: r.space, past: r.past, people: [] }));
    if (!s.people.some((p) => p.id === r.person)) s.people.push({ id: r.person, name: name.get(r.person) ?? "", answer: r.answer, note: r.note, attendance: r.attendance, attendanceDemo: r.attendanceDemo && r.attendance !== null });
  }
  return out;
}

export async function answer(viewerId: string, sessionId: string, personId: string, ans: Answer, note?: string): Promise<Code> {
  if (!isId(viewerId) || !isId(personId)) return "notfound";
  const s = await teamSession(sessionId);
  if (!s) return "notfound";
  if (!(await expected(s)).some((r) => r.id === personId) || !(await mayAnswer(viewerId, personId))) return "notfound";
  const text = typeof note === "string" ? note.trim() : "";
  if (!isAnswer(ans) || text.length > NOTE_MAX || text.includes("\u0000")) return "invalid";
  if (s.past) return "closed";
  await sql`insert into session_participant (organization_id, session_id, person_id, role, status, rsvp, rsvp_note, rsvp_at, rsvp_by_person_id, rsvp_demo)
    values (${s.org}, ${s.id}, ${personId}, 'participant', 'signed_up', ${ans}::rsvp_answer, ${text || null}, now(), ${viewerId}, false)
    on conflict (session_id, person_id, role) do update set rsvp = excluded.rsvp, rsvp_note = excluded.rsvp_note,
      rsvp_at = now(), rsvp_by_person_id = excluded.rsvp_by_person_id, rsvp_demo = false`;
  return "ok";
}

// ---------- coaches ----------

export type Counts = { going: number; maybe: number; not_going: number; none: number };
export type CoachSession = { id: string; title: string; day: string; startMin: number; past: boolean; open: boolean; taken: boolean; counts: Counts; demo: boolean;
  people: { id: string; name: string; answer: Answer | null; note: string | null; demo: boolean }[] };

/** The group's next `n` team sessions, plus up to two recent ones still waiting for attendance. Null unless the viewer coaches it. */
export async function teamUpcoming(viewerId: string, groupId: string, n = 3): Promise<CoachSession[] | null> {
  if (!isId(viewerId) || !isId(groupId) || !(await isCoach(viewerId, [groupId]))) return null;
  const sessions = await sql<Session[]>`
    (select ${COLS} from scheduled_session s join allocation a on a.id = s.allocation_id join space sp on sp.id = s.space_id join organization o on o.id = s.organization_id
      where ${TEAM} and s.starts_at <= now() + interval '30 minutes' and s.ends_at + interval '7 days' >= now()
        and exists (select 1 from session_eligible_group e where e.session_id = s.id and e.group_id = ${groupId})
        and not exists (select 1 from session_participant x where x.session_id = s.id and x.attendance is not null)
      order by s.starts_at desc limit 2)
    union all
    (select ${COLS} from scheduled_session s join allocation a on a.id = s.allocation_id join space sp on sp.id = s.space_id join organization o on o.id = s.organization_id
      where ${TEAM} and s.starts_at > now()
        and exists (select 1 from session_eligible_group e where e.session_id = s.id and e.group_id = ${groupId})
      order by s.starts_at limit ${n})`;
  const seen = new Set<string>();
  const out: CoachSession[] = [];
  for (const s of sessions.sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt))) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const rows = await expected(s);
    const counts: Counts = { going: 0, maybe: 0, not_going: 0, none: 0 };
    for (const r of rows) counts[r.answer ?? "none"]++;
    out.push({
      id: s.id, title: s.title, day: s.day, startMin: s.startMin, past: s.past, open: s.open,
      taken: rows.some((r) => r.mark !== null), counts, demo: rows.some((r) => r.rsvpDemo && r.answer !== null),
      people: rows.map((r) => ({ id: r.id, name: r.name, answer: r.answer, note: r.note, demo: r.rsvpDemo && r.answer !== null })),
    });
  }
  return out;
}

const dayLabel = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Posts one team-chat message naming the players who haven't answered. "none" when everyone has. */
export async function nudge(viewerId: string, sessionId: string): Promise<Code | "none"> {
  if (!isId(viewerId)) return "notfound";
  const s = await teamSession(sessionId);
  if (!s || !(await isCoach(viewerId, s.groups))) return "notfound";
  if (s.past) return "closed";
  const missing = (await expected(s)).filter((r) => r.answer === null);
  if (!missing.length) return "none";
  const held = await groupsHeldOn(viewerId, "team.manage");
  const group = s.groups.find((g) => held.includes(g))!;
  const conv = await conversationForGroup(viewerId, group);
  if (!conv) return "notfound";
  const names = missing.map((r) => r.name.split(" ")[0]);
  const list = names.join(", ");
  const who = list.length > 1500 ? `${names.slice(0, 60).join(", ")} and ${names.length - 60} more` : list;
  const body = `${missing.length} of you haven't said whether you're coming to ${s.title} on ${dayLabel(s.day)}: ${who}. Tap Going, Maybe or Can't go on the Calendar.`;
  const r = await postMessage(viewerId, conv, body, {});
  return r === "ok" ? "ok" : r === "invalid" ? "invalid" : "notfound";
}

export type Sheet = { id: string; title: string; day: string; startMin: number; open: boolean; taken: boolean;
  rows: { id: string; name: string; answer: Answer | null; note: string | null; mark: Mark | null; suggested: Mark | null; demo: boolean; answerDemo: boolean }[] };

export async function sheet(viewerId: string, sessionId: string): Promise<Sheet | null> {
  if (!isId(viewerId)) return null;
  const s = await teamSession(sessionId);
  if (!s || !(await isCoach(viewerId, s.groups))) return null;
  const rows = await expected(s);
  return {
    id: s.id, title: s.title, day: s.day, startMin: s.startMin, open: s.open, taken: rows.some((r) => r.mark !== null),
    rows: rows.map((r) => ({
      id: r.id, name: r.name, answer: r.answer, note: r.note, mark: r.mark, demo: r.attendanceDemo && r.mark !== null, answerDemo: r.rsvpDemo && r.answer !== null,
      suggested: r.answer === "going" || r.answer === "maybe" ? "present" : r.answer === "not_going" ? "excused" : null,
    })),
  };
}

/** Saves a mark for every expected player, in one transaction, and logs it. */
export async function takeAttendance(viewerId: string, sessionId: string, marks: Record<string, Mark>): Promise<Code> {
  if (!isId(viewerId)) return "notfound";
  const s = await teamSession(sessionId);
  if (!s || !(await isCoach(viewerId, s.groups))) return "notfound";
  if (!s.open) return "closed";
  const rows = await expected(s);
  const keys = marks && typeof marks === "object" ? Object.keys(marks) : [];
  const want = new Set(rows.map((r) => r.id));
  if (keys.length !== want.size || keys.some((k) => !want.has(k) || !Object.hasOwn(marks, k) || !isMark(marks[k]))) return "invalid";
  const tally = { present: 0, absent: 0, excused: 0 };
  for (const k of keys) tally[marks[k]]++;
  await sql.begin(async (tx) => {
    for (const r of rows) {
      await tx`insert into session_participant (organization_id, session_id, person_id, role, status, attendance, attendance_at, attendance_by_person_id, attendance_demo)
        values (${s.org}, ${s.id}, ${r.id}, 'participant', 'signed_up', ${marks[r.id]}::attendance_mark, now(), ${viewerId}, false)
        on conflict (session_id, person_id, role) do update set attendance = excluded.attendance, attendance_at = now(),
          attendance_by_person_id = excluded.attendance_by_person_id, attendance_demo = false`;
    }
    await tx`insert into audit_event (organization_id, actor_person_id, action, entity, entity_id, before, after)
      values (${s.org}, ${viewerId}, 'attendance.take', 'scheduled_session', ${s.id}, null,
        ${JSON.stringify({ title: s.title, day: dayLabel(s.day), ...tally })}::jsonb)`;
  });
  return "ok";
}

export type Record_ = { present: number; absent: number; excused: number; demo: boolean };

/** Each player's marks over the group's team sessions this season. */
export async function seasonRecord(groupId: string): Promise<Map<string, Record_>> {
  const out = new Map<string, Record_>();
  if (!isId(groupId)) return out;
  const [g] = await sql<{ org: string }[]>`select organization_id as org from person_group where id = ${groupId}`;
  if (!g) return out;
  const season = await currentSeason(g.org);
  const rows = await sql<{ id: string; mark: Mark; demo: boolean }[]>`
    select x.person_id as id, x.attendance::text as mark, x.attendance_demo as demo
    from session_participant x join scheduled_session s on s.id = x.session_id join allocation a on a.id = s.allocation_id
    left join season se on se.id = ${season?.id ?? null}
    where ${TEAM} and x.attendance is not null and x.role = 'participant'
      and exists (select 1 from session_eligible_group e where e.session_id = s.id and e.group_id = ${groupId})
      and (se.id is null or s.starts_at::date between se.starts_on and se.ends_on)`;
  for (const r of rows) {
    const v = out.get(r.id) ?? { present: 0, absent: 0, excused: 0, demo: false };
    v[r.mark]++;
    v.demo ||= r.demo;
    out.set(r.id, v);
  }
  return out;
}
